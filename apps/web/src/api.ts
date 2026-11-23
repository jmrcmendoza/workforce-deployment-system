import { useEffect, useLayoutEffect, useState } from "react";

export class ApiError extends Error {
  constructor(message: string, readonly status: number, readonly code?: string, readonly fieldErrors?: Record<string, string>) {
    super(message);
  }
}

let sessionVersion = 0;

export function updateSessionVersion() {
  sessionVersion += 1;
}

export async function api<T>(
  path: string,
  method = "GET",
  body?: unknown,
  signal?: AbortSignal,
  extraHeaders?: HeadersInit,
): Promise<T> {
  const requestSession = sessionVersion;
  const headers = new Headers(extraHeaders);
  if (body !== undefined) headers.set("Content-Type", "application/json");
  const res = await fetch("/api" + path, {
    method,
    signal,
    credentials: "same-origin",
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!res.ok) {
    if (path !== "/session" && requestSession === sessionVersion && !signal?.aborted) {
      if (res.status === 401) window.dispatchEvent(new Event("session-expired"));
      if (res.status === 403) window.dispatchEvent(new Event("access-denied"));
    }
    const detail = await res.json().catch(() => ({}));
    throw new ApiError(
      detail.error ?? "Unable to complete the request.",
      res.status,
      detail.code,
      detail.fieldErrors,
    );
  }
  return res.status === 204 ? (undefined as T) : res.json();
}
export function message(error: unknown) {
  return error instanceof Error
    ? error.message
    : "Unable to complete the request.";
}

export function writeMessage(error: unknown) {
  return error instanceof ApiError && error.status < 500
    ? error.message
    : "The save could not be confirmed. Check the current records before submitting again.";
}

export function useList<T>(path: string | null, revision = 0) {
  const [attempt, setAttempt] = useState(0);
  const key = path === null ? null : JSON.stringify([path, revision, attempt]);
  const [result, setResult] = useState<{ key: string; value?: T; error?: string }>();

  useLayoutEffect(() => {
    if (path === null || key === null) return;
    const controller = new AbortController();
    api<T>(path, "GET", undefined, controller.signal).then(value => {
      if (!controller.signal.aborted) setResult({ key, value });
    }).catch(error => {
      if (!controller.signal.aborted) {
        const keep = !(error instanceof ApiError) || ![401, 403].includes(error.status);
        setResult(previous => ({ key, error: message(error), value: keep ? previous?.value : undefined }));
      }
    });
    return () => controller.abort();
  }, [path, key]);

  return {
    value: key === null ? undefined : result?.value,
    error: key === result?.key ? result?.error : undefined,
    updating: key !== null && key !== result?.key,
    retry: () => setAttempt(value => value + 1),
  };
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
