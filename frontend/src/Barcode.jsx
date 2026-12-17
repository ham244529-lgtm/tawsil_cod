import { useEffect, useRef } from 'react';
import JsBarcode from 'jsbarcode';

/** Real Code 128 barcode. The value is an ID only (PRD-… / WSL-…), no personal data. */
export default function Barcode({ value, height = 56, fontSize = 14 }) {
  const ref = useRef(null);
  useEffect(() => {
    if (ref.current && value) {
      try {
        JsBarcode(ref.current, value, {
          format: 'CODE128', height, fontSize, margin: 4, displayValue: true,
        });
      } catch { /* invalid value: show text only */ }
    }
  }, [value, height, fontSize]);
  return <svg ref={ref} className="barcode" role="img" aria-label={`Code-barres ${value}`} />;
}
