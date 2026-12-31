import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { TableName, Tables } from "../core/types";
import type { PullResult, SyncAdapter } from "./adapter";

const BUCKET = "files";
/** Pulls re-read this much history so a row that committed late is not missed. */
const OVERLAP_MS = 5000;

/** Returns the Supabase client, or null when the app is not configured (local-only mode). */
export function createSupabase(): SupabaseClient | null {
  const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
  const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;
  if (!url || !key) return null;
  return createClient(url, key);
}

const toSnakeKey = (k: string) => k.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);
const toCamelKey = (k: string) => k.replace(/_([a-z])/g, (_, c: string) => c.toUpperCase());

/** App record -> database row. */
export function toWire(row: object): Record<string, unknown> {
  return Object.fromEntries(Object.entries(row).map(([k, v]) => [toSnakeKey(k), v]));
}

/** Database row -> app record. Drops the columns the app does not model. */
export function fromWire<T>(row: Record<string, unknown>): T {
  const { user_id: _u, server_updated_at: _s, ...rest } = row;
  return Object.fromEntries(Object.entries(rest).map(([k, v]) => [toCamelKey(k), v])) as T;
}

export class SupabaseAdapter implements SyncAdapter {
  readonly name = "supabase";
  readonly id: string;

  constructor(
    private readonly client: SupabaseClient,
    private readonly userId: string,
    private readonly pageSize = 500,
  ) {
    this.id = `supabase:${userId}`;
  }

  async pull<K extends TableName>(table: K, cursor: string | null): Promise<PullResult<Tables[K]>> {
    let q = this.client
      .from(table)
      .select("*")
      .order("server_updated_at", { ascending: true })
      .limit(this.pageSize + 1);
    if (cursor) q = q.gte("server_updated_at", cursor);
    const { data, error } = await q;
    if (error) throw new Error(error.message);

    const all = (data ?? []) as Record<string, unknown>[];
    const page = all.slice(0, this.pageSize);
    const last = page[page.length - 1]?.["server_updated_at"] as string | undefined;
    let hasMore = all.length > page.length;
    let next = cursor;
    if (last) {
      if (hasMore) {
        // Stuck on one timestamp: stop instead of looping forever.
        if (last === cursor) hasMore = false;
        next = last;
      } else {
        const back = new Date(Date.parse(last) - OVERLAP_MS).toISOString();
        next = cursor && Date.parse(cursor) > Date.parse(back) ? cursor : back;
      }
    }
    return { rows: page.map((r) => fromWire<Tables[K]>(r)), cursor: next, hasMore };
  }

  async push<K extends TableName>(table: K, rows: Tables[K][]): Promise<void> {
    if (rows.length === 0) return;
    const { error } = await this.client.from(table).upsert(rows.map(toWire), { onConflict: "id" });
    if (error) throw new Error(error.message);
  }

  private path(p: string): string {
    return `${this.userId}/${p}`;
  }

  async putBlob(path: string, blob: Blob): Promise<void> {
    const { error } = await this.client.storage
      .from(BUCKET)
      .upload(this.path(path), blob, { upsert: true, contentType: blob.type || undefined });
    if (error) throw new Error(error.message);
  }

  async getBlob(path: string): Promise<Blob> {
    const { data, error } = await this.client.storage.from(BUCKET).download(this.path(path));
    if (error || !data) throw new Error(error?.message ?? "download failed");
    return data;
  }

  async removeBlob(path: string): Promise<void> {
    const { error } = await this.client.storage.from(BUCKET).remove([this.path(path)]);
    if (error) throw new Error(error.message);
  }
}
