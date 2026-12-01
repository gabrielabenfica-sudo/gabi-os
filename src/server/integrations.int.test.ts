import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/server/db";
import { listWorkspaces } from "@/server/workspaces";
import { encrypt, decrypt } from "@/server/crypto";
import { createTestUser } from "../../tests/factories";
import { createEvent, deleteEvent, updateEvent } from "./calendar";
import { syncGoogleConnection, updateExternalCalendar } from "./integrations/google-calendar";

/**
 * Estes testes exercitam a NOSSA lógica de sincronização com respostas simuladas
 * no formato documentado das APIs (fetch substituído). Não substituem um teste
 * real com uma conta Google — isso depende de credenciais de produção.
 */

const TZ = "America/Sao_Paulo";
type Call = { method: string; url: string; body?: unknown };

function stubFetch(handler: (c: Call) => { status?: number; json?: unknown } | undefined) {
  const calls: Call[] = [];
  vi.stubGlobal("fetch", async (input: string | URL, init: RequestInit = {}) => {
    const call: Call = { method: (init.method ?? "GET").toUpperCase(), url: String(input), body: init.body && typeof init.body === "string" ? JSON.parse(init.body) : init.body };
    calls.push(call);
    const r = handler(call) ?? { status: 404, json: { error: { message: `sem simulação para ${call.method} ${call.url}` } } };
    return new Response(r.status === 204 ? null : JSON.stringify(r.json ?? {}), { status: r.status ?? 200, headers: { "Content-Type": "application/json" } });
  });
  return calls;
}

beforeEach(() => {
  process.env.GOOGLE_CLIENT_ID = "test-client";
  process.env.GOOGLE_CLIENT_SECRET = "test-secret";
  process.env.APP_URL = "http://localhost:3000";
});
afterEach(() => vi.unstubAllGlobals());

async function googleSetup(opts: { expired?: boolean } = {}) {
  const user = await createTestUser();
  const pessoal = (await listWorkspaces(user.id)).find((w) => w.kind === "PESSOAL")!;
  const conn = await db.calendarConnection.create({
    data: {
      userId: user.id,
      provider: "google",
      accountEmail: "gabi@gmail.com",
      accessTokenEnc: encrypt("access-1"),
      refreshTokenEnc: encrypt("refresh-1"),
      expiresAt: new Date(Date.now() + (opts.expired ? -60_000 : 3600_000)),
      status: "ACTIVE",
      calendars: { create: { externalId: "primary@gmail.com", name: "Gabi", isPrimary: true, selected: true } },
    },
    include: { calendars: true },
  });
  return { user, pessoal, conn, cal: conn.calendars[0]! };
}

describe("Google Calendar (respostas simuladas)", () => {
  it("importa eventos do calendário ligado, ignora cancelados e calendários sem ambiente", async () => {
    const { user, pessoal, conn, cal } = await googleSetup();
    const soon = new Date(Date.now() + 2 * 86_400_000);
    const iso = (d: Date) => d.toISOString();
    let remote: Record<string, unknown>[] = [
      { id: "g1", status: "confirmed", etag: '"1"', summary: "Dentista", start: { dateTime: iso(soon) }, end: { dateTime: iso(new Date(soon.getTime() + 3600_000)) } },
      { id: "g2", status: "confirmed", summary: "Viagem", start: { date: iso(soon).slice(0, 10) }, end: { date: iso(new Date(soon.getTime() + 2 * 86_400_000)).slice(0, 10) } },
      { id: "g3", status: "cancelled" },
    ];
    const calls = stubFetch((c) => (c.method === "GET" && c.url.includes("/events?") ? { json: { items: remote } } : undefined));

    // Sem ambiente ligado: nada sincroniza
    await syncGoogleConnection(user.id, conn.id, TZ);
    expect(calls.filter((c) => c.url.includes("/events?"))).toHaveLength(0);

    await updateExternalCalendar(user.id, cal.id, { workspaceId: pessoal.id });
    const [r] = await syncGoogleConnection(user.id, conn.id, TZ);
    expect(r).toMatchObject({ created: 2, deleted: 0 });
    const events = await db.calendarEvent.findMany({ where: { externalCalendarId: cal.id, deletedAt: null }, orderBy: { title: "asc" } });
    expect(events.map((e) => [e.title, e.allDay, e.workspaceId])).toEqual([["Dentista", false, pessoal.id], ["Viagem", true, pessoal.id]]);
    const url = new URL(calls.find((c) => c.url.includes("/events?"))!.url);
    expect(url.searchParams.get("singleEvents")).toBe("true");
    expect(url.pathname).toContain(encodeURIComponent("primary@gmail.com"));

    // Removido no Google → excluído no app; status local é preservado na atualização
    await db.calendarEvent.update({ where: { id: events[0]!.id }, data: { status: "DONE" } });
    remote = [{ ...remote[0]!, summary: "Dentista (remarcado)" }];
    const [r2] = await syncGoogleConnection(user.id, conn.id, TZ);
    expect(r2).toMatchObject({ updated: 1, deleted: 1 });
    const dent = await db.calendarEvent.findUniqueOrThrow({ where: { id: events[0]!.id } });
    expect(dent).toMatchObject({ title: "Dentista (remarcado)", status: "DONE", syncState: "SYNCED" });
    expect((await db.calendarEvent.findUniqueOrThrow({ where: { id: events[1]!.id } })).deletedAt).not.toBeNull();
    expect(await db.integrationSyncLog.count({ where: { userId: user.id, provider: "google", status: "SUCCESS" } })).toBeGreaterThan(0);
  });

  it("envia ao Google o que é criado, alterado e excluído no ambiente ligado; falha fica pendente", async () => {
    const { user, pessoal, cal } = await googleSetup({ expired: true });
    await updateExternalCalendar(user.id, cal.id, { workspaceId: pessoal.id });
    let fail = false;
    const calls = stubFetch((c) => {
      if (c.url.startsWith("https://oauth2.googleapis.com/token")) return { json: { access_token: "access-2", expires_in: 3600 } };
      if (fail) return { status: 503, json: { error: { message: "Backend Error" } } };
      if (c.method === "POST" && c.url.endsWith("/events")) return { json: { id: "remote-1", etag: '"a"', updated: new Date().toISOString() } };
      if (c.method === "PATCH") return { json: { id: "remote-1", etag: '"b"' } };
      if (c.method === "DELETE") return { status: 204 };
      return undefined;
    });
    const day = new Date(Date.now() + 5 * 86_400_000).toISOString().slice(0, 10);
    const res = await createEvent(user.id, { workspaceId: pessoal.id, title: "Mentoria", startDate: day, startTime: "10:00", endDate: day, endTime: "11:00", rrule: "FREQ=WEEKLY;INTERVAL=1" }, TZ);
    if (!res.saved) throw new Error("não salvou");
    // Token expirado foi renovado antes da chamada
    expect(calls[0]!.url).toContain("oauth2.googleapis.com/token");
    const conn = await db.calendarConnection.findFirstOrThrow({ where: { userId: user.id } });
    expect(decrypt(conn.accessTokenEnc!)).toBe("access-2");
    const post = calls.find((c) => c.method === "POST" && c.url.endsWith("/events"))!;
    expect(post.body).toMatchObject({ summary: "Mentoria", recurrence: ["RRULE:FREQ=WEEKLY;INTERVAL=1"] });
    let ev = await db.calendarEvent.findUniqueOrThrow({ where: { id: res.event.id } });
    expect(ev).toMatchObject({ externalId: "remote-1", externalCalendarId: cal.id, syncState: "SYNCED" });

    // Ocorrências da série criada no app não voltam duplicadas na leitura
    const inst = { id: "remote-1_20261030T130000Z", recurringEventId: "remote-1", summary: "Mentoria", start: { dateTime: new Date(Date.now() + 5 * 86_400_000).toISOString() }, end: { dateTime: new Date(Date.now() + 5 * 86_400_000 + 3600_000).toISOString() } };
    const prev = calls.length;
    const callsHandler = (c: Call) => (c.method === "GET" && c.url.includes("/events?") ? { json: { items: [inst] } } : undefined);
    vi.unstubAllGlobals();
    stubFetch(callsHandler);
    const [r] = await syncGoogleConnection(user.id, cal.connectionId, TZ);
    expect(r).toMatchObject({ created: 0, skipped: 1 });
    void prev;

    // Falha no envio não impede salvar no app
    vi.unstubAllGlobals();
    fail = true;
    stubFetch((c) => (c.method === "PATCH" ? { status: 503, json: { error: { message: "Backend Error" } } } : undefined));
    const upd = await updateEvent(user.id, ev.id, { workspaceId: pessoal.id, title: "Mentoria em grupo", startDate: day, startTime: "10:00", endDate: day, endTime: "11:00" }, TZ);
    expect(upd.saved).toBe(true);
    ev = await db.calendarEvent.findUniqueOrThrow({ where: { id: ev.id } });
    expect(ev).toMatchObject({ title: "Mentoria em grupo", syncState: "PENDING_PUSH" });

    // Na próxima sincronização, o pendente é enviado; excluir no app exclui no Google
    vi.unstubAllGlobals();
    const c2 = stubFetch((c) => {
      if (c.method === "PATCH") return { json: { id: "remote-1", etag: '"c"' } };
      if (c.method === "DELETE") return { status: 204 };
      if (c.method === "GET") return { json: { items: [{ id: "remote-1", status: "confirmed", summary: "Mentoria em grupo", start: { dateTime: ev.start.toISOString() }, end: { dateTime: ev.end.toISOString() } }] } };
      return undefined;
    });
    const [r3] = await syncGoogleConnection(user.id, cal.connectionId, TZ);
    expect(r3!.pushed).toBe(1);
    expect(c2.find((c) => c.method === "PATCH")!.body).toMatchObject({ summary: "Mentoria em grupo" });
    await deleteEvent(user.id, ev.id);
    expect(c2.some((c) => c.method === "DELETE" && c.url.endsWith("/events/remote-1"))).toBe(true);
    expect((await db.calendarEvent.findUniqueOrThrow({ where: { id: ev.id } })).syncState).toBe("SYNCED");
  });

  it("ambientes sem calendário ligado continuam só no app", async () => {
    const { user } = await googleSetup();
    const turbo = (await listWorkspaces(user.id)).find((w) => w.kind === "TURBO")!;
    const calls = stubFetch(() => undefined);
    const day = new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10);
    const res = await createEvent(user.id, { workspaceId: turbo.id, title: "Reunião TURBO", startDate: day, startTime: "14:00", endDate: day, endTime: "15:00" }, TZ);
    expect(res.saved).toBe(true);
    expect(calls).toHaveLength(0);
  });
});
