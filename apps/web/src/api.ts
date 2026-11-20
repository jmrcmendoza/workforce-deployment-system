import { useEffect, useState } from "react";

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export async function api<T>(
  path: string,
  method = "GET",
  body?: unknown,
  signal?: AbortSignal,
): Promise<T> {
  const res = await fetch("/api" + path, {
    method,
    signal,
    credentials: "same-origin",
    headers: body === undefined ? {} : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!res.ok) {
    if (res.status === 401 && path !== "/session" && !signal?.aborted)
      window.dispatchEvent(new Event("session-expired"));
    if (res.status === 403 && path !== "/session" && !signal?.aborted)
      window.dispatchEvent(new Event("access-denied"));
    const detail = await res.json().catch(() => ({}));
    throw new ApiError(
      detail.error ?? "Unable to complete the request.",
      res.status,
    );
  }
  return res.status === 204 ? (undefined as T) : res.json();
}
export function message(error: unknown) {
  return error instanceof Error
    ? error.message
    : "Unable to complete the request.";
}
export function useResource<T>(
  path: string,
) {
  const [result, setResult] = useState<{
    path: string;
    value?: T;
    error?: string;
  }>();
  useEffect(() => {
    const controller = new AbortController();
    api<T>(path, "GET", undefined, controller.signal)
      .then((value) => {
        if (!controller.signal.aborted) setResult({ path, value });
      })
      .catch((error) => {
        if (!controller.signal.aborted)
          setResult({ path, error: message(error) });
      });
    return () => controller.abort();
  }, [path]);
  const current = result?.path === path ? result : undefined;
  return {
    value: current?.value,
    error: current?.error,
    setValue: (value: T) => setResult({ path, value }),
  };
}
