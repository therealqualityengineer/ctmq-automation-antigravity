import type { APIRequestContext } from '@playwright/test';
import type { CleanupEntity, TestCleanup } from '../utils/testCleanup';

export interface ApiResponse<T = any> {
  status: number;
  ok: boolean;
  data: T;
}

/**
 * Phase 8.4 — Base REST API Client for Hybrid API Seeding (`api/BaseApiClient.ts`).
 *
 * PERMANENT RULE (Rule 0):
 * All test data creation, mutation, and cleanup happens EXCLUSIVELY via official
 * backend REST endpoints (`/api/...`) authenticated via Playwright's `page.request`.
 * Direct database writes are strictly forbidden.
 */
export class BaseApiClient {
  protected readonly request: APIRequestContext;
  protected readonly cleanup?: TestCleanup;

  constructor(request: APIRequestContext, cleanup?: TestCleanup) {
    this.request = request;
    this.cleanup = cleanup;
  }

  protected track(entity: CleanupEntity, id: number | string | null | undefined): void {
    if (this.cleanup && id !== null && id !== undefined) {
      this.cleanup.track(entity, id);
    }
  }

  async send<T = any>(
    method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
    endpoint: string,
    payload?: unknown,
    timeoutMs: number = 15000
  ): Promise<ApiResponse<T>> {
    const opts = payload !== undefined ? { data: payload, timeout: timeoutMs } : { timeout: timeoutMs };
    let response;
    if (method === 'GET') response = await this.request.get(endpoint, { timeout: timeoutMs });
    else if (method === 'POST') response = await this.request.post(endpoint, opts);
    else if (method === 'PUT') response = await this.request.put(endpoint, opts);
    else if (method === 'PATCH') response = await this.request.patch(endpoint, opts);
    else response = await this.request.delete(endpoint, { timeout: timeoutMs });

    let data: any = null;
    try {
      data = await response.json();
    } catch {
      try {
        data = { rawText: await response.text() };
      } catch {
        data = null;
      }
    }

    return {
      status: response.status(),
      ok: response.status() >= 200 && response.status() < 300,
      data: data as T
    };
  }

  async get<T = any>(endpoint: string): Promise<ApiResponse<T>> {
    return this.send<T>('GET', endpoint);
  }

  async post<T = any>(endpoint: string, payload: unknown): Promise<ApiResponse<T>> {
    return this.send<T>('POST', endpoint, payload);
  }

  async put<T = any>(endpoint: string, payload: unknown): Promise<ApiResponse<T>> {
    return this.send<T>('PUT', endpoint, payload);
  }

  async delete<T = any>(endpoint: string): Promise<ApiResponse<T>> {
    return this.send<T>('DELETE', endpoint);
  }

  protected extractId(data: any): number | string | undefined {
    return data?.id ?? data?.data?.id;
  }

  protected extractItems<T = any>(data: any): T[] {
    if (Array.isArray(data)) return data;
    if (Array.isArray(data?.items)) return data.items;
    if (Array.isArray(data?.data)) return data.data;
    return [];
  }

  protected uniqueTag(prefix: string): string {
    const rand = Math.floor(100 + Math.random() * 899);
    return `${prefix}_${Date.now().toString().slice(-6)}${rand}`;
  }
}
