import { rosettePath } from "../../lib/summed-line";

/**
 * The rosette sits beside a verified result and nowhere else. Its lobe count
 * is the minor number of the release it vouches for.
 */
export default function Rosette({ version, size = 148 }: { version: string; size?: number }) {
  const lobes = Math.max(5, Number(version.split(".")[1]) || 13);
  return (
    <svg className="rosette" viewBox="0 0 200 200" width={size} height={size} aria-hidden="true">
      <path d={rosettePath(lobes)} />
    </svg>
  );
}
