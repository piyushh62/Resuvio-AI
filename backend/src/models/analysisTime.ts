// A Firestore serverTimestamp sentinel is a write instruction, never a response date.
export function analysisTime(value: unknown): string | null {
    if (value == null) return null;
    let date: Date;
    if (value instanceof Date) date = value;
    else if (typeof value === 'string' || typeof value === 'number') date = new Date(value);
    else if (typeof value === 'object') {
        const stamp = value as { seconds?: number; _seconds?: number; nanoseconds?: number; _nanoseconds?: number };
        const seconds = stamp.seconds ?? stamp._seconds;
        if (typeof seconds !== 'number') return null;
        date = new Date(seconds * 1000 + Math.floor((stamp.nanoseconds ?? stamp._nanoseconds ?? 0) / 1e6));
    } else return null;
    return Number.isFinite(date.getTime()) ? date.toISOString() : null;
}
