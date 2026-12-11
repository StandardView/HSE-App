import React from 'react';

export const SkeletonBox: React.FC<{ className?: string }> = ({ className = 'h-4 w-full' }) => (
  <div
    className={`animate-pulse rounded-md bg-slate-200/80 dark:bg-slate-800 ${className}`}
    aria-hidden="true"
  />
);

export const AppLoadingSkeleton: React.FC = () => (
  <div className="min-h-screen bg-[#F4F7FB] dark:bg-slate-950 flex">
    <div className="hidden lg:flex lg:flex-col lg:w-[260px] border-l border-[#E2E8F0] dark:border-slate-800 bg-white dark:bg-slate-900 p-5 gap-6">
      <div className="flex items-center gap-3">
        <SkeletonBox className="w-10 h-10 rounded-lg shrink-0" />
        <div className="flex-1 space-y-2">
          <SkeletonBox className="h-3.5 w-28" />
          <SkeletonBox className="h-3 w-20" />
        </div>
      </div>
      <div className="space-y-2.5">
        {Array.from({ length: 8 }).map((_, i) => (
          <SkeletonBox key={i} className="h-10 w-full rounded-lg" />
        ))}
      </div>
    </div>
    <div className="flex-1 flex flex-col">
      <div className="h-14 bg-white dark:bg-slate-900 border-b border-[#E2E8F0] dark:border-slate-800 px-6 flex items-center justify-between">
        <SkeletonBox className="h-5 w-44" />
        <div className="flex items-center gap-2">
          <SkeletonBox className="h-9 w-28 rounded-lg" />
          <SkeletonBox className="h-9 w-9 rounded-lg" />
        </div>
      </div>
      <div className="p-6 max-w-7xl w-full mx-auto space-y-6">
        <SkeletonBox className="h-14 w-full rounded-xl" />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {Array.from({ length: 6 }).map((_, i) => (
            <div
              key={i}
              className="rounded-xl bg-white dark:bg-slate-900 border border-[#E2E8F0] dark:border-slate-800 p-5 space-y-3"
            >
              <SkeletonBox className="h-3.5 w-24" />
              <SkeletonBox className="h-8 w-16" />
              <SkeletonBox className="h-3 w-36" />
            </div>
          ))}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <SkeletonBox className="h-64 w-full rounded-xl" />
          <SkeletonBox className="h-64 w-full rounded-xl" />
        </div>
      </div>
    </div>
  </div>
);
