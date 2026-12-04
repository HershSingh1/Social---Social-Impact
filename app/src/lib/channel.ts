let mounts = 0;

/**
 * A realtime channel name that is new on every call. supabase-js returns the same channel for a repeated name, and a
 * channel that is already subscribed refuses new listeners, so two screens (or one screen mounted twice) that
 * subscribe to the same thing would crash on the second `.on()`. Call it inside the effect that subscribes.
 */
export const uniqueChannel = (name: string) => `${name}:${++mounts}`;
