import { createClient } from "@supabase/supabase-js";

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY;

export const supabase = url && key ? createClient(url, key) : null;

const explicitDemoSetting = import.meta.env.VITE_ENABLE_DEMO_MODE;
export const DEMO_MODE_ENABLED =
  !import.meta.env.PROD &&
  (explicitDemoSetting === undefined || explicitDemoSetting !== "false");
