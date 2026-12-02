import { useEffect, useState } from 'react';
import { AccessibilityInfo } from 'react-native';

/** True while the iOS Reduce Motion setting is on. Sheets and other movement then jump straight to their end state. */
export function useReducedMotion() {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    let live = true;
    void AccessibilityInfo.isReduceMotionEnabled().then(value => { if (live) setReduced(value); });
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduced);
    return () => { live = false; subscription.remove(); };
  }, []);
  return reduced;
}
