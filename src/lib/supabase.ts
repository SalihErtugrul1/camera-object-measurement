import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export type MeasurementRow = {
  id: number;
  object_name: string;
  size_cm: number;
  confidence: number;
  created_at: string;
};

export type ReferenceRow = {
  id: number;
  name: string;
  min_cm: number;
  max_cm: number;
  color: string;
};

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

export const supabase: SupabaseClient | null =
  url && key ? createClient(url, key) : null;

export const isSupabaseConfigured = Boolean(supabase);
