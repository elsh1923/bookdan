import {
  MyIdentitiesSchema,
  AlertPrefsSchema,
  AppConfigSchema,
  BookingSchema,
  ChatSchema,
  DateChangeQuoteSchema,
  CheckinLookupSchema,
  SuggestResponseSchema,
  EarningsSchema,
  RoomBlockListSchema,
  RoomsChartSchema,
  GuestProfileSchema,
  PartnerBookingListSchema,
  HotelDisputeSchema,
  PartnerBookingSchema,
  PartnerReviewListSchema,
  StatementListSchema,
  PaymentSessionSchema,
  LoyaltySchema,
  PropertyDetailSchema,
  QuoteSchema,
  RatesSchema,
  SearchResponseSchema,
  SupportTicketCreatedSchema,
  SupportTicketDetailSchema,
  SupportTicketListSchema,
  VoucherSchema,
  type Identity,
} from '@bookdan/domain';
import { z } from 'zod';
import { ApiError, type Api, type AuthApi, type PartnerApi, type SearchParams, type SignIn, type Tokens } from './types';

/**
 * The real client: the same Api and PartnerApi contracts as the mocks, over HTTP to the Go backend (backend/api/openapi.yaml).
 * Every response is checked against its schema, so a server that drifts from the contract fails loudly here instead of
 * showing broken screens. Errors arrive in the backend's one shape and become ApiError with the same stable codes.
 */
export interface HttpOptions {
  /** For example https://api.bookdan.com (no trailing slash, no /v1). */
  baseUrl: string;
  app: 'guest' | 'partner';
  /** A stable id for this install, or a function that finds one. At least 8 characters. */
  deviceId: string | (() => Promise<string>);
  platform: 'android' | 'ios' | 'web';
  /** This build's version (like 0.2.0), sent as X-App-Version so the server can ask an old build to update. */
  appVersion?: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

/** A sign-in answer: tokens, who signed in (the Google email for Google), and the account's other sign-in methods. */
const SignInBody = z.object({
  token: z.string(),
  refresh_token: z.string(),
  identity: z.object({ type: z.enum(['phone', 'email']), value: z.string() }).optional(),
  has_password: z.boolean().default(false),
  google_linked: z.boolean().default(false),
});

function signIn(r: z.infer<typeof SignInBody>, fallback?: Identity): SignIn {
  const identity = r.identity ?? fallback;
  if (!identity) throw new ApiError('SERVER', 'The server did not say who signed in');
  return { token: r.token, refresh_token: r.refresh_token, identity, has_password: r.has_password, google_linked: r.google_linked };
}

const ErrorBody = z.object({ error: z.object({ code: z.string(), message: z.string(), request_id: z.string().optional(), details: z.unknown().optional() }) });

function createCore(o: HttpOptions) {
  let token: string | null = null;
  const doFetch = o.fetchImpl ?? fetch;
  const base = o.baseUrl.replace(/\/+$/, '') + '/v1';

  /** Sends a request and returns the response as it is. A lost connection, a DNS failure and a timeout all become one NETWORK error. */
  async function send(
    method: 'GET' | 'POST' | 'PUT' | 'DELETE',
    path: string,
    body?: unknown,
    headers: Record<string, string> = {},
    timeoutMs?: number,
  ): Promise<Response> {
    const deviceId = typeof o.deviceId === 'string' ? o.deviceId : await o.deviceId();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs ?? o.timeoutMs ?? 15_000);
    let res: Response;
    try {
      res = await doFetch(base + path, {
        method,
        signal: controller.signal,
        headers: {
          'Content-Type': 'application/json',
          'X-App': o.app,
          'X-Device-Id': deviceId,
          'X-Platform': o.platform,
          ...(o.appVersion ? { 'X-App-Version': o.appVersion } : {}),
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
          ...headers,
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    } catch {
      throw new ApiError('NETWORK', 'No connection'); // offline, DNS, timeout
    } finally {
      clearTimeout(timer);
    }
    return res;
  }

  /** The error a failed response stands for: the server's own code and message when it sent them. */
  function errorFrom(res: Response, json: unknown): ApiError {
    const parsed = ErrorBody.safeParse(json);
    if (parsed.success) {
      const { code, message, request_id, details } = parsed.data.error;
      return new ApiError(code === 'INTERNAL' ? 'SERVER' : code, message, request_id, details);
    }
    return new ApiError(res.status >= 500 ? 'SERVER' : 'INVALID_STATE', `Unexpected response (${res.status})`);
  }

  async function request<S extends z.ZodTypeAny>(
    method: 'GET' | 'POST' | 'PUT' | 'DELETE',
    path: string,
    schema: S | null,
    body?: unknown,
    headers: Record<string, string> = {},
    timeoutMs?: number,
  ): Promise<z.infer<S>> {
    const res = await send(method, path, body, headers, timeoutMs);
    let json: unknown = null;
    try {
      json = await res.json();
    } catch {
      // not JSON: handled below
    }
    if (!res.ok) throw errorFrom(res, json);
    if (!schema) return undefined as z.infer<S>;
    const ok = schema.safeParse(json);
    if (!ok.success) throw new ApiError('SERVER', 'The server answered in an unexpected shape');
    return ok.data;
  }

  /** A GET whose answer is text (a CSV file), not JSON. */
  async function requestText(path: string, timeoutMs?: number): Promise<string> {
    const res = await send('GET', path, undefined, {}, timeoutMs);
    if (!res.ok) {
      let json: unknown = null;
      try {
        json = await res.json();
      } catch {
        // not JSON: errorFrom says what it can
      }
      throw errorFrom(res, json);
    }
    return res.text();
  }

  const auth: AuthApi = {
    setToken(t) {
      token = t;
    },
    async requestOtp(identity: Identity) {
      // Sending the email or SMS can take a few seconds: give it 30.
      await request('POST', '/auth/otp/request', null, { type: identity.type, value: identity.value }, {}, 30_000);
    },
    async verifyOtp(identity, code) {
      const r = await request('POST', '/auth/otp/verify', SignInBody, { type: identity.type, value: identity.value, code });
      return signIn(r, identity);
    },
    async signInWithGoogle(idToken) {
      return signIn(await request('POST', '/auth/google', SignInBody, { id_token: idToken }));
    },
    async loginWithPassword(identity, password) {
      const r = await request('POST', '/auth/password/login', SignInBody, { type: identity.type, value: identity.value, password });
      return signIn(r, identity);
    },
    async registerWithPassword(identity, code, password) {
      const r = await request('POST', '/auth/password/register', SignInBody, { type: identity.type, value: identity.value, code, password });
      return signIn(r, identity);
    },
    async resetPassword(identity, code, newPassword) {
      await request('POST', '/auth/password/reset', null, { type: identity.type, value: identity.value, code, new_password: newPassword });
    },
    async logoutOtherDevices() {
      const path = o.app === 'partner' ? '/partner/sessions/revoke-others' : '/me/sessions/revoke-others';
      return request('POST', path, z.object({ revoked: z.number().int() }));
    },
    async refresh(refreshToken): Promise<Tokens> {
      const r = await request('POST', '/auth/refresh', z.object({ token: z.string(), refresh_token: z.string() }), { refresh_token: refreshToken });
      return { token: r.token, refresh_token: r.refresh_token };
    },
    async logout(refreshToken) {
      await request('POST', '/auth/logout', null, { refresh_token: refreshToken });
    },
    async getAppConfig() {
      return request('GET', '/app-config?app=' + o.app, AppConfigSchema);
    },
  };
  return { request, requestText, auth };
}

function searchQuery(p: SearchParams): string {
  const q = new URLSearchParams({ check_in: p.check_in, check_out: p.check_out, guests: String(p.guests) });
  if (p.q) q.set('q', p.q);
  if (p.rooms && p.rooms > 1) q.set('rooms', String(p.rooms));
  if (p.types?.length) q.set('types', p.types.join(','));
  for (const area of p.areas ?? []) q.append('area', area);
  if (p.max_center_km) q.set('max_center_km', String(p.max_center_km));
  if (p.amenities?.length) q.set('amenities', p.amenities.join(','));
  if (p.sort && p.sort !== 'recommended') q.set('sort', p.sort);
  if (p.min_price) q.set('min_price', String(p.min_price));
  if (p.max_price) q.set('max_price', String(p.max_price));
  if (p.min_rating) q.set('min_rating', String(p.min_rating));
  if (p.breakfast) q.set('breakfast', '1');
  if (p.deals) q.set('deals', '1');
  if (p.lat != null && p.lng != null) {
    q.set('lat', String(p.lat));
    q.set('lng', String(p.lng));
  }
  if (p.cursor) q.set('cursor', p.cursor);
  return q.toString();
}

const BookingList = z.object({ items: z.array(BookingSchema), next_cursor: z.string().nullable().optional() });
const ProfileEnvelope = z.object({ profile: GuestProfileSchema.nullable() });
const PayResponse = z.object({ booking: BookingSchema, session: PaymentSessionSchema.nullable() });

export function createHttpApi(options: HttpOptions): Api {
  const { request, auth } = createCore({ ...options, app: 'guest' });
  return {
    ...auth,
    search: (p) => request('GET', `/search?${searchQuery(p)}`, SearchResponseSchema),
    getProperty: (p) =>
      request('GET', `/properties/${encodeURIComponent(p.id)}?${new URLSearchParams({ check_in: p.check_in, check_out: p.check_out })}`, PropertyDetailSchema),
    createQuote: (p) => request('POST', '/quotes', QuoteSchema, p),
    getRates: () => request('GET', '/rates', RatesSchema),
    suggest: async (q) => (await request('GET', `/suggest?${new URLSearchParams({ q })}`, SuggestResponseSchema)).items,
    createHold: (p) =>
      request(
        'POST', '/bookings', BookingSchema,
        { quote_id: p.quote_id, guest_name: p.guest_name, special_requests: p.special_requests, booked_for_other: p.booked_for_other, guest_phone: p.guest_phone },
        { 'Idempotency-Key': p.idempotency_key },
      ),
    startPayment: (p) => request('POST', `/bookings/${encodeURIComponent(p.booking_id)}/pay`, PayResponse, { method: p.method }),
    getBooking: (id) => request('GET', `/bookings/${encodeURIComponent(id)}`, BookingSchema),
    // The server pages the list (newest first); the app asks for pages of 50 until there are no more (up to 500 bookings).
    listBookings: async () => {
      const all: z.infer<typeof BookingSchema>[] = [];
      let cursor: string | undefined;
      for (let page = 0; page < 10; page++) {
        const q = new URLSearchParams({ limit: '50' });
        if (cursor) q.set('cursor', cursor);
        const r = await request('GET', `/bookings?${q}`, BookingList);
        all.push(...r.items);
        if (!r.next_cursor) break;
        cursor = r.next_cursor;
      }
      return all;
    },
    getProfile: async () => (await request('GET', '/me/profile', ProfileEnvelope)).profile,
    getLoyalty: () => request('GET', '/me/loyalty', LoyaltySchema),
    getIdentities: () => request('GET', '/me/identities', MyIdentitiesSchema),
    setPassword: (change) => request('PUT', '/me/password', MyIdentitiesSchema, change),
    linkGoogle: (idToken) => request('POST', '/me/identities/google', MyIdentitiesSchema, { id_token: idToken }),
    sendLinkCode: async (identity) => {
      await request('POST', '/me/identities/code', null, { type: identity.type, value: identity.value }, {}, 30_000);
    },
    confirmLink: (identity, code, merge) => request('POST', '/me/identities/confirm', MyIdentitiesSchema, { type: identity.type, value: identity.value, code, merge }),
    saveProfile: async (input) => {
      const r = await request('PUT', '/me/profile', ProfileEnvelope, input);
      if (!r.profile) throw new ApiError('SERVER', 'The server did not return the saved profile');
      return r.profile;
    },
    deleteProfile: async () => {
      await request('DELETE', '/me/profile', null);
    },
    listSupportTickets: async () => (await request('GET', '/support/tickets', SupportTicketListSchema)).tickets,
    getSupportTicket: async (id) => (await request('GET', `/support/tickets/${encodeURIComponent(id)}`, SupportTicketDetailSchema)).ticket,
    createSupportTicket: (t) => request('POST', '/support/tickets', SupportTicketCreatedSchema, t),
    replySupportTicket: async (id, message) => {
      await request('POST', `/support/tickets/${encodeURIComponent(id)}/messages`, null, { message });
    },
    closeSupportTicket: async (id) => {
      await request('POST', `/support/tickets/${encodeURIComponent(id)}/close`, null);
    },
    deleteAccount: async () => {
      await request('DELETE', '/me/account', null, { confirm: 'DELETE' });
    },
    registerPushToken: async (r) => {
      await request('PUT', '/me/devices/push-token', null, r);
    },
    syncSaved: async (change) =>
      (await request('POST', '/me/saved/sync', z.object({ items: z.array(z.object({ property_id: z.string() })) }), change)).items.map((x) => x.property_id),
    quoteDateChange: (id, d) => request('POST', `/bookings/${encodeURIComponent(id)}/change-dates/quote`, DateChangeQuoteSchema, d),
    changeBookingDates: (id, d) => request('POST', `/bookings/${encodeURIComponent(id)}/change-dates`, BookingSchema, d),
    payDateChange: (id, method) => request('POST', `/bookings/${encodeURIComponent(id)}/change-dates/pay`, BookingSchema, { method: method ?? 'chapa' }),
    cancelDateChange: (id) => request('POST', `/bookings/${encodeURIComponent(id)}/change-dates/cancel`, BookingSchema),
    getChat: (id) => request('GET', `/bookings/${encodeURIComponent(id)}/messages`, ChatSchema),
    sendChatMessage: async (id, message) => {
      await request('POST', `/bookings/${encodeURIComponent(id)}/messages`, null, { message });
    },
    logHotelCall: async (id) => {
      await request('POST', `/bookings/${encodeURIComponent(id)}/call`, null);
    },
    raiseDispute: (id, d) => request('POST', `/bookings/${encodeURIComponent(id)}/dispute`, BookingSchema, d),
    cancelBooking: (id) => request('POST', `/bookings/${encodeURIComponent(id)}/cancel`, BookingSchema),
    releaseHold: (id) => request('POST', `/bookings/${encodeURIComponent(id)}/release`, BookingSchema),
    submitReview: (id, review) => request('POST', `/bookings/${encodeURIComponent(id)}/review`, BookingSchema, review),
    getPriceAlerts: async () => (await request('GET', '/me/price-alerts', z.object({ enabled: z.boolean() }))).enabled,
    setPriceAlerts: async (enabled) => (await request('PUT', '/me/price-alerts', z.object({ enabled: z.boolean() }), { enabled })).enabled,
    addReviewPhoto: (id, image) => request('POST', `/bookings/${encodeURIComponent(id)}/review/photos`, BookingSchema, { image }, {}, 90_000),
    getVoucher: (id) => request('GET', `/bookings/${encodeURIComponent(id)}/voucher`, VoucherSchema),
    // No demo controls: those exist only on the mock.
  };
}

export function createHttpPartnerApi(options: HttpOptions): PartnerApi {
  const { request, requestText, auth } = createCore({ ...options, app: 'partner' });
  return {
    ...auth,
    registerPushToken: async (r) => {
      await request('PUT', '/partner/devices/push-token', null, r);
    },
    revealGuestId: (id) => request('POST', `/partner/bookings/${encodeURIComponent(id)}/guest/reveal`, z.object({ id_number: z.string() })),
    getBooking: (id) => request('GET', `/partner/bookings/${encodeURIComponent(id)}`, PartnerBookingSchema),
    listBookings: async () => {
      let first = await request('GET', '/partner/bookings?limit=100', PartnerBookingListSchema);
      const items = [...first.items];
      for (let page = 0; page < 10 && first.next_cursor; page++) {
        first = await request('GET', `/partner/bookings?limit=100&cursor=${encodeURIComponent(first.next_cursor)}`, PartnerBookingListSchema);
        items.push(...first.items);
      }
      return { ...first, items, next_cursor: null };
    },
    acceptBooking: (id) => request('POST', `/partner/bookings/${encodeURIComponent(id)}/accept`, PartnerBookingSchema),
    declineBooking: (id, reason) => request('POST', `/partner/bookings/${encodeURIComponent(id)}/decline`, PartnerBookingSchema, { reason }),
    cancelBooking: (id, reason, note) => request('POST', `/partner/bookings/${encodeURIComponent(id)}/cancel`, PartnerBookingSchema, { reason, note }),
    relocateBooking: (id, reason, note) => request('POST', `/partner/bookings/${encodeURIComponent(id)}/relocate`, PartnerBookingSchema, { reason, note }),
    getDispute: async (id) => (await request('GET', `/partner/bookings/${encodeURIComponent(id)}/dispute`, HotelDisputeSchema)).dispute,
    sendDisputeStatement: async (id, message) => {
      await request('POST', `/partner/bookings/${encodeURIComponent(id)}/dispute/statement`, null, { message });
    },
    getVoucherKey: () => request('GET', '/keys/voucher', z.object({ kid: z.string(), public_key: z.string() })),
    syncCheckins: async (items) => (await request('POST', '/partner/checkin/sync', z.object({ results: z.array(z.object({ reference: z.string(), result: z.string() })) }), { items })).results,
    getStatements: async (month, propertyId) => {
      const q = new URLSearchParams();
      if (month) q.set('month', month);
      if (propertyId) q.set('property_id', propertyId);
      return (await request('GET', `/partner/statements${q.size ? `?${q}` : ''}`, StatementListSchema)).statements;
    },
    getStatementCsv: (month, propertyId) => requestText(`/partner/statements?${new URLSearchParams({ month, property_id: propertyId, format: 'csv' })}`, 30_000),
    getAlertPreferences: async () => (await request('GET', '/partner/alert-preferences', AlertPrefsSchema)).hotels,
    setAlertPreferences: async (id, muted) => {
      await request('PUT', `/partner/alert-preferences/${encodeURIComponent(id)}`, null, { muted_kinds: muted });
    },
    listReviews: async () => (await request('GET', '/partner/reviews', PartnerReviewListSchema)).reviews,
    replyToReview: async (id, text) => {
      await request('PUT', `/partner/reviews/${encodeURIComponent(id)}/reply`, null, { text });
    },
    removeReviewReply: async (id) => {
      await request('DELETE', `/partner/reviews/${encodeURIComponent(id)}/reply`, null);
    },
    getChat: (id) => request('GET', `/partner/bookings/${encodeURIComponent(id)}/messages`, ChatSchema),
    sendChatMessage: async (id, message) => {
      await request('POST', `/partner/bookings/${encodeURIComponent(id)}/messages`, null, { message });
    },
    listSupportTickets: async () => (await request('GET', '/partner/support/tickets', SupportTicketListSchema)).tickets,
    getSupportTicket: async (id) => (await request('GET', `/partner/support/tickets/${encodeURIComponent(id)}`, SupportTicketDetailSchema)).ticket,
    createSupportTicket: (t) => request('POST', '/partner/support/tickets', SupportTicketCreatedSchema, t),
    replySupportTicket: async (id, message) => {
      await request('POST', `/partner/support/tickets/${encodeURIComponent(id)}/messages`, null, { message });
    },
    closeSupportTicket: async (id) => {
      await request('POST', `/partner/support/tickets/${encodeURIComponent(id)}/close`, null);
    },
    lookupCheckin: (query) => request('POST', '/partner/checkin/lookup', CheckinLookupSchema, query),
    getEarnings: () => request('GET', '/partner/earnings', EarningsSchema),
    getRoomsChart: (o) => {
      const q = new URLSearchParams();
      if (o?.property_id) q.set('property_id', o.property_id);
      if (o?.from) q.set('from', o.from);
      if (o?.days) q.set('days', String(o.days));
      return request('GET', `/partner/rooms?${q}`, RoomsChartSchema);
    },
    listRoomBlocks: async (property_id) => (await request('GET', `/partner/rooms/blocks?${new URLSearchParams(property_id ? { property_id } : {})}`, RoomBlockListSchema)).blocks,
    createRoomBlock: async (input) => {
      await request('POST', '/partner/rooms/blocks', null, input);
    },
    releaseRoomBlock: async (id) => {
      await request('DELETE', `/partner/rooms/blocks/${encodeURIComponent(id)}`, null);
    },
    markNoShow: (id) => request('POST', `/partner/bookings/${encodeURIComponent(id)}/no-show`, PartnerBookingSchema),
    checkInGuest: (id) => request('POST', `/partner/bookings/${encodeURIComponent(id)}/check-in`, PartnerBookingSchema),
  };
}
