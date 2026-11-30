"use server";

import { headers } from "next/headers";
import { getSessionUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { DEVICE_MODES, parseUserAgent, type DeviceMode } from "@/lib/device";

/** Anota o tipo de aparelho e navegador de quem está logado (uma vez por dia, ver DeviceBeacon). */
export async function recordDevice(mode: string, touchMac: boolean) {
  const user = await getSessionUser();
  if (!user) return;
  const safeMode: DeviceMode = (DEVICE_MODES as readonly string[]).includes(mode) ? (mode as DeviceMode) : "site";
  const ua = (await headers()).get("user-agent") ?? "";
  const { os, browser } = parseUserAgent(ua, touchMac === true);
  const supabase = await createClient();
  // Sem a migration 20261130000000_aparelhos.sql a função não existe; aí só não anota nada.
  await supabase.rpc("record_device", { p_os: os, p_browser: browser, p_mode: safeMode });
}
