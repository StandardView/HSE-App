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

const publicProfile = (profile: Record<string, unknown>) => ({
  id: profile.id,
  organization_id: profile.organization_id,
  full_name: profile.full_name,
  email: profile.email,
  role: profile.role,
  department_id: profile.department_id,
  status: profile.status,
  created_at: profile.created_at,
  updated_at: profile.updated_at,
});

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

    const { data: profile, error: profileError } = await admin.rpc("create_managed_profile", {
      p_actor_id: actor.id,
      p_auth_user_id: invited.user.id,
      p_full_name: fullName,
      p_email: email,
      p_role: role,
      p_department_id: departmentId,
    });

    if (profileError || !profile) {
      const { error: cleanupError } = await admin.auth.admin.deleteUser(invited.user.id);
      return json({
        error: profileError?.message || "Profile creation failed.",
        auth_user_cleanup: cleanupError ? "failed; manual cleanup is required" : "completed",
      }, 500);
    }

    return json({ profile: publicProfile(profile as Record<string, unknown>), invitation_sent: true }, 201);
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

    // Auth ban/unban is an external Auth API operation, so it cannot share the
    // PostgreSQL transaction. Apply it first and compensate if the atomic profile
    // mutation/audit RPC rejects the change.
    const { error: authUpdateError } = await admin.auth.admin.updateUserById(target.auth_user_id, {
      ban_duration: status === "active" ? "none" : "876000h",
    });
    if (authUpdateError) {
      return json({ error: "Auth status update failed; profile data was not changed: " + authUpdateError.message }, 500);
    }

    const { data: updated, error: updateError } = await admin.rpc("update_managed_profile", {
      p_actor_id: actor.id,
      p_target_id: target.id,
      p_role: role,
      p_status: status,
    });
    if (updateError || !updated) {
      const { error: compensationError } = await admin.auth.admin.updateUserById(target.auth_user_id, {
        ban_duration: target.status === "active" ? "none" : "876000h",
      });
      return json({
        error: updateError?.message || "Profile update failed.",
        auth_compensation: compensationError ? "failed; Auth status requires manual reconciliation" : "completed",
      }, 500);
    }

    return json({ profile: publicProfile(updated as Record<string, unknown>) }, 200);
  }

  return json({ error: "Unsupported action." }, 400);
});
