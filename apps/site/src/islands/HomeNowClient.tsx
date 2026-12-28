/**
 * The home page's summed line, kept current in a static build: it is
 * prerendered for the build time, then redrawn for the reader's clock when it
 * hydrates. The Next page renders it for each request.
 */
import { useEffect, useState } from "react";
import { HomeSummedLine } from "@web/components/home/HomeNow";

export function HomeSummedLineClient({ at, label }: { at: number; label?: string }) {
  const [now, setNow] = useState(at);
  useEffect(() => {
    setNow(Date.now());
  }, []);
  return <HomeSummedLine at={now} label={label} />;
}
