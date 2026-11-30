"use client";

import { useEffect } from "react";
import { recordDevice } from "@/app/device/actions";

/** Avisa o servidor, uma vez por dia em cada aparelho, se a pessoa usa o site, o app instalado ou o app da Google Play. */
export function DeviceBeacon() {
  useEffect(() => {
    try {
      const standalone =
        matchMedia("(display-mode: standalone), (display-mode: fullscreen)").matches ||
        (navigator as Navigator & { standalone?: boolean }).standalone === true;
      const mode = document.documentElement.hasAttribute("data-android-app")
        ? "app_android"
        : standalone
          ? "instalado"
          : "site";
      const touchMac = /Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1;
      const key = "sp_device_seen";
      const today = new Date().toISOString().slice(0, 10);
      const stamp = `${today}:${mode}`;
      if (localStorage.getItem(key) === stamp) return;
      localStorage.setItem(key, stamp);
      recordDevice(mode, touchMac).catch(() => localStorage.removeItem(key));
    } catch {
      // localStorage bloqueado (aba anônima etc.): não anota, sem problema.
    }
  }, []);
  return null;
}
