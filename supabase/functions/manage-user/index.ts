import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const allowedOrigin = Deno.env.get("ALLOWED_ORIGIN")?.trim() || "https://invalid.invalid";
const corsHeaders = {
  "Access-Control-Allow-Origin": allowedOrigin,
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Vary": "Origin",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

const roles = new Set([
  "super_admin",
  "hse_manager",
  "hse_officer",
  "department_manager",
  "employee",
]);
const statuses = new Set(["active", "inactive", "suspended"]);

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed." }, 405);

  const authorization = req.headers.get("Authorization") || "";
  const token = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
  if (!token) return json({ error: "Authentication required." }, 401);

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !anonKey || !serviceRoleKey) {
    return json({ error: "Server configuration is incomplete." }, 500);
  }

  const authClient = createClient(supabaseUrl, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: authData, error: authError } = await authClient.auth.getUser(token);
  if (authError || !authData.user) return json({ error: "Invalid or expired session." }, 401);

  const { data: actor, error: actorError } = await admin
    .from("profiles")
    .select("id, organization_id, full_name, email, role, status")
    .eq("auth_user_id", authData.user.id)
    .eq("status", "active")
    .maybeSingle();

  if (actorError || !actor || actor.role !== "super_admin") {
    return json({ error: "Only an active Super Admin may manage users." }, 403);
  }

  let input: Record<string, unknown>;
  try {
    input = await req.json();
  } catch {
    return json({ error: "Invalid JSON body." }, 400);
  }

  const action = input.action;
  if (action === "create") {
    const fullName = typeof input.full_name === "string" ? input.full_name.trim() : "";
    const email = typeof input.email === "string" ? input.email.trim().toLowerCase() : "";
    const role = typeof input.role === "string" ? input.role : "";
    const departmentId = typeof input.department_id === "string" && input.department_id
      ? input.department_id
      : null;

    if (!fullName || fullName.length > 160 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
        !roles.has(role)) {
      return json({ error: "Name, valid email and an allowed non-admin role are required." }, 400);
    }

    if (departmentId) {
      const { data: department, error } = await admin
        .from("departments")
        .select("id")
        .eq("id", departmentId)
        .eq("organization_id", actor.organization_id)
        .maybeSingle();
      if (error || !department) return json({ error: "Department is not in the active organization." }, 400);
    }

    const { data: invited, error: inviteError } = await admin.auth.admin.inviteUserByEmail(email, {
      data: { full_name: fullName, organization_id: actor.organization_id },
    });
    if (inviteError || !invited.user) {
      return json({ error: inviteError?.message || "User invitation failed." }, 400);
    }

    const now = new Date().toISOString();
    const { data: profile, error: profileError } = await admin
      .from("profiles")
      .insert({
        auth_user_id: invited.user.id,
        organization_id: actor.organization_id,
        full_name: fullName,
        email,
        role,
        department_id: departmentId,
        status: "active",
        created_at: now,
        updated_at: now,
      })
      .select("id, organization_id, full_name, email, role, department_id, status, created_at, updated_at")
      .single();

    if (profileError || !profile) {
      await admin.auth.admin.deleteUser(invited.user.id);
      return json({ error: profileError?.message || "Profile creation failed; invited auth user was rolled back." }, 500);
    }

    await admin.from("audit_events").insert({
      organization_id: actor.organization_id,
      actor_id: actor.id,
      actor_name: actor.full_name,
      actor_role: actor.role,
      action: "ایجاد کاربر جدید",
      entity_type: "profile",
      entity_id: profile.id,
      details: { email, role },
    });

    return json({ profile, invitation_sent: true }, 201);
  }

  if (action === "update") {
    const targetId = typeof input.user_id === "string" ? input.user_id : "";
    const role = typeof input.role === "string" ? input.role : "";
    const status = typeof input.status === "string" ? input.status : "";
    if (!targetId || !roles.has(role) || !statuses.has(status)) {
      return json({ error: "User id, valid role and valid status are required." }, 400);
    }
    if (targetId === actor.id) {
      return json({ error: "You cannot change your own role or status." }, 409);
    }

    const { data: target, error: targetError } = await admin
      .from("profiles")
      .select("id, auth_user_id, organization_id, full_name, email, role, department_id, status")
      .eq("id", targetId)
      .eq("organization_id", actor.organization_id)
      .maybeSingle();
    if (targetError || !target || !target.auth_user_id) {
      return json({ error: "Target profile was not found or is not linked to Auth." }, 404);
    }

    if (target.role === "super_admin" && target.status === "active" &&
        (role !== "super_admin" || status !== "active")) {
      const { count, error } = await admin
        .from("profiles")
        .select("id", { count: "exact", head: true })
        .eq("organization_id", actor.organization_id)
        .eq("role", "super_admin")
        .eq("status", "active");
      if (error || (count ?? 0) <= 1) {
        return json({ error: "The last active Super Admin cannot be demoted or deactivated." }, 409);
      }
    }

    const { data: updated, error: updateError } = await admin
      .from("profiles")
      .update({ role, status, updated_at: new Date().toISOString() })
      .eq("id", target.id)
      .eq("organization_id", actor.organization_id)
      .select("id, organization_id, full_name, email, role, department_id, status, created_at, updated_at")
      .single();
    if (updateError || !updated) return json({ error: updateError?.message || "Profile update failed." }, 500);

    const { error: authUpdateError } = await admin.auth.admin.updateUserById(target.auth_user_id, {
      ban_duration: status === "active" ? "none" : "876000h",
    });
    if (authUpdateError) {
      await admin.from("profiles").update({
        role: target.role,
        status: target.status,
        updated_at: new Date().toISOString(),
      }).eq("id", target.id);
      return json({ error: "Auth status update failed; profile changes were rolled back: " + authUpdateError.message }, 500);
    }

    await admin.from("audit_events").insert({
      organization_id: actor.organization_id,
      actor_id: actor.id,
      actor_name: actor.full_name,
      actor_role: actor.role,
      action: "تغییر نقش/وضعیت کاربر",
      entity_type: "profile",
      entity_id: target.id,
      details: { from_role: target.role, to_role: role, from_status: target.status, to_status: status },
    });

    return json({ profile: updated }, 200);
  }

  return json({ error: "Unsupported action." }, 400);
});
