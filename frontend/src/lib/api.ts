/**
 * Returns the backend API base URL.
 * In production (non-localhost browser), routes through Next.js /backend-api proxy to Render.
 */
export function getBackendUrl(): string {
    if (
        typeof window !== "undefined" &&
        window.location.hostname !== "localhost" &&
        window.location.hostname !== "127.0.0.1"
    ) {
        return "/backend-api";
    }
    return (
        process.env.NEXT_PUBLIC_BACKEND_URL ||
        process.env.NEXT_PUBLIC_API_URL ||
        "http://localhost:8000"
    );
}
