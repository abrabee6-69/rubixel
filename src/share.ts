export type ShareResult = "shared" | "copied" | "failed";

/**
 * Uses the system share sheet when it exists. Otherwise copies the link.
 * Never throws: a blocked share is reported as "failed".
 */
export async function shareLink(data: {
  url: string;
  title: string;
  text?: string;
}): Promise<ShareResult> {
  if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
    try {
      // Some browsers leave the share promise open. Do not wait forever.
      const done = await Promise.race([
        navigator
          .share({ title: data.title, text: data.text, url: data.url })
          .then(() => true)
          .catch((error: unknown) =>
            error instanceof DOMException && error.name === "AbortError" ? true : false
          ),
        new Promise<"later">((resolve) => window.setTimeout(() => resolve("later"), 1200)),
      ]);
      if (done === true) return "shared";
    } catch {
      // Fall through to a copy.
    }
  }
  if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(data.url);
      return "copied";
    } catch {
      // Fall through to the old copy method.
    }
  }
  try {
    const area = document.createElement("textarea");
    area.value = data.url;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.top = "-1000px";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand("copy");
    area.remove();
    return ok ? "copied" : "failed";
  } catch {
    return "failed";
  }
}
