import { useEffect, useState } from 'react';
import { onUdfChange } from '../core/udf';

/** Changes whenever a custom-function answer arrives (or the functions change): use it as a memo dependency. */
export function useUdfVersion(): number {
  const [v, setV] = useState(0);
  useEffect(() => onUdfChange(() => setV((x) => x + 1)), []);
  return v;
}
