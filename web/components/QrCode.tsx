"use client";

import qrcode from "qrcode-generator";
import { useEffect, useMemo, useState } from "react";

/** Dark modules as one SVG path: one `h1v1h-1z` square per module. */
function modulePath(text: string): { size: number; d: string } {
  const qr = qrcode(0, "M");
  qr.addData(text);
  qr.make();
  const count = qr.getModuleCount();
  let d = "";
  for (let row = 0; row < count; row += 1) {
    for (let col = 0; col < count; col += 1) {
      if (qr.isDark(row, col)) d += `M${col} ${row}h1v1h-1z`;
    }
  }
  return { size: count, d };
}

interface QrCodeProps {
  /** Site-relative path, e.g. `/passport/amb-220`. The current origin is prepended. */
  path: string;
  label: string;
  size?: number;
}

/**
 * QR code for a page of this site. Generated in the browser from the address the
 * site is actually served at, so it is correct on localhost and once deployed.
 */
export default function QrCode({ path, label, size = 96 }: QrCodeProps) {
  const [url, setUrl] = useState<string | null>(null);

  useEffect(() => {
    setUrl(new URL(path, window.location.origin).toString());
  }, [path]);

  const code = useMemo(() => (url ? modulePath(url) : null), [url]);
  const quiet = 2;

  return (
    <span className="qr" style={{ width: size, height: size }}>
      {code ? (
        <svg
          role="img"
          aria-label={`${label}: ${url}`}
          viewBox={`${-quiet} ${-quiet} ${code.size + quiet * 2} ${code.size + quiet * 2}`}
          width={size}
          height={size}
          shapeRendering="crispEdges"
        >
          <rect x={-quiet} y={-quiet} width={code.size + quiet * 2} height={code.size + quiet * 2} fill="#ffffff" />
          <path d={code.d} fill="#221e33" />
        </svg>
      ) : null}
    </span>
  );
}
