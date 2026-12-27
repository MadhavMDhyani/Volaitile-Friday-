export const Skeleton = ({
  className = '',
  width,
  height,
  rounded = 'rounded-[6px]',
}) => {
  return (
    <div
      className={`skeleton-shimmer border border-border ${rounded} ${className}`}
      style={{
        width: width,
        height: height,
      }}
      aria-hidden="true"
    />
  );
};

export const ProjectCardSkeleton = () => (
  <div className="flex flex-col justify-between rounded-[10px] tile p-5 h-44">
    <div>
      <div className="flex items-center justify-between">
        <Skeleton width="60%" height="20px" />
        <Skeleton width="45px" height="18px" rounded="rounded-full" />
      </div>
      <div className="mt-3 space-y-2">
        <Skeleton width="90%" height="12px" />
        <Skeleton width="70%" height="12px" />
      </div>
    </div>
    <div className="flex items-center justify-between border-t border-border pt-3">
      <Skeleton width="80px" height="14px" />
      <Skeleton width="60px" height="14px" />
    </div>
  </div>
);

export const FileItemSkeleton = () => (
  <div className="flex items-center gap-2.5 px-3 py-2 border-b border-border">
    <Skeleton width="16px" height="16px" rounded="rounded-[4px]" />
    <Skeleton width="70%" height="14px" />
  </div>
);

export const MessageSkeleton = () => (
  <div className="flex flex-col gap-2 p-3">
    <div className="flex items-center gap-2">
      <Skeleton width="20px" height="20px" rounded="rounded-full" />
      <Skeleton width="120px" height="14px" />
    </div>
    <Skeleton width="80%" height="32px" rounded="rounded-[6px]" />
  </div>
);

export default Skeleton;
