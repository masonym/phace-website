import { randomUUID } from 'crypto';
import type { Square } from 'square';
import { ANY_STAFF_ID } from '@/lib/config/booking';
import { clinicDayRange } from '@/lib/utils/clinicTime';
import { squareClient, squareLocationId } from '@/lib/services/squareClient';
import type { ConsentAnswer } from '@/lib/utils/consentForms';

const client = squareClient;
const CACHE_TTL_MS = 5 * 60 * 1000;
const MS_PER_MINUTE = 60_000;

export interface ServiceCategory {
    id: string;
    name: string;
    description?: string;
    imageUrl?: string;
    updatedAt?: string;
    isActive: boolean;
}

export interface ServiceVariation {
    id: string;
    name: string;
    price: number;
    duration: number;
    isActive: boolean;
    version: number;
}

export interface Service {
    id: string;
    categoryIds: string[];
    name: string;
    description?: string;
    price: number;
    duration: number;
    imageUrl?: string;
    isActive: boolean;
    updatedAt?: string;
    variationId: string;
    variations: ServiceVariation[];
}

export interface ServiceAddon {
    id: string;
    name: string;
    description?: string;
    price: number;
    duration: number;
    isActive: boolean;
    variationId: string;
    version: number;
}

export interface StaffMember {
    id: string;
    name: string;
    email?: string;
    phone?: string;
    bio?: string;
    imageUrl?: string;
    isActive: boolean;
    createdAt: string;
    updatedAt?: string;
}

export interface ConsentFormResponse {
    formId: string;
    formTitle: string;
    responses: ConsentAnswer[];
}

export interface Appointment {
    id: string;
    clientName: string;
    clientEmail: string;
    clientPhone: string;
    serviceId: string;
    serviceName: string;
    variationVersion: number;
    staffId: string;
    staffName: string;
    startTime: string;
    status: string;
    totalPrice: number;
    totalDuration: number;
    addons: ServiceAddon[];
    notes?: string;
    consentFormResponses: ConsentFormResponse[];
    userId?: string;
    createdAt: string;
    updatedAt?: string;
}

export interface AppointmentConfirmation {
    id: string;
    serviceIds: string[];
    serviceNames: string[];
    staffId: string;
    staffName: string;
    startTime: string;
    status: string;
    totalPrice: number;
    totalDuration: number;
    notes?: string;
    createdAt: string;
    updatedAt?: string;
}

export interface CreateAppointmentParams {
    clientName: string;
    clientEmail: string;
    clientPhone: string;
    /** A catalog item ID or item variation ID. Variation IDs select that exact variation. */
    serviceId: string;
    staffId: string;
    startTime: string;
    addons?: string[];
    notes?: string;
    consentFormResponses?: ConsentFormResponse[];
    userId?: string;
    paymentNonce?: string;
}

export class SlotUnavailableError extends Error {
    constructor() {
        super('Selected time slot is no longer available');
        this.name = 'SlotUnavailableError';
    }
}

export interface TimeSlot {
    startTime: string;
    endTime: string;
    available: boolean;
    staffId?: string;
    staffName?: string;
}

type CacheEntry<T> = { value: T; expiresAt: number };

function createTtlCache<T>() {
    const entries = new Map<string, CacheEntry<T>>();
    return {
        get(key: string): T | undefined {
            const entry = entries.get(key);
            if (!entry) return undefined;
            if (entry.expiresAt <= Date.now()) {
                entries.delete(key);
                return undefined;
            }
            return entry.value;
        },
        set(key: string, value: T): T {
            entries.set(key, { value, expiresAt: Date.now() + CACHE_TTL_MS });
            return value;
        },
    };
}

const servicesByCategoryCache = createTtlCache<Service[]>();
const serviceByIdCache = createTtlCache<Service>();
const staffByVariationCache = createTtlCache<StaffMember[]>();
const staffByIdCache = createTtlCache<StaffMember>();

function numberValue(value: number | bigint | null | undefined): number {
    return value == null ? 0 : Number(value);
}

function minutes(ms: number): number {
    return Math.ceil(ms / MS_PER_MINUTE);
}

function isPresent<T>(value: T | null | undefined): value is T {
    return value != null;
}

function catalogVariations(item: Square.CatalogObject.Item): Square.CatalogObject.ItemVariation[] {
    return (item.itemData?.variations ?? []).filter(
        (variation): variation is Square.CatalogObject.ItemVariation => variation.type === 'ITEM_VARIATION'
    );
}

function serviceCategories(itemData: Square.CatalogItem): string[] {
    const categoryIds = (itemData.categories ?? []).map(category => category.id).filter(isPresent);
    return categoryIds.length > 0 ? categoryIds : [itemData.categoryId].filter(isPresent);
}

function variationSummary(variation: Square.CatalogObject.ItemVariation): ServiceVariation {
    const data = variation.itemVariationData;
    return {
        id: variation.id,
        version: numberValue(variation.version),
        name: data?.name ?? 'Regular',
        price: numberValue(data?.priceMoney?.amount),
        duration: numberValue(data?.serviceDuration),
        isActive: data?.availableForBooking !== false,
    };
}

function serviceFromItem(
    item: Square.CatalogObject.Item,
    preferredVariationId?: string
): Service | null {
    if (!item.itemData) return null;

    const variations = catalogVariations(item).map(variationSummary);
    const bookable = variations.filter(variation => variation.duration > 0);
    const firstBookable = bookable[0];
    if (!firstBookable) return null;
    const selected = bookable.find(variation => variation.id === preferredVariationId) ?? firstBookable;

    return {
        id: item.id,
        categoryIds: serviceCategories(item.itemData),
        name: item.itemData.name ?? 'Unnamed Service',
        description: item.itemData.descriptionPlaintext ?? item.itemData.description ?? undefined,
        price: selected.price,
        duration: selected.duration,
        isActive: item.itemData.isArchived !== true,
        updatedAt: item.updatedAt,
        variationId: selected.id,
        variations,
    };
}

function customDurationMs(variation: Square.CatalogObject.ItemVariation): number {
    const attribute = Object.values(variation.customAttributeValues ?? {}).find(
        value => value.name?.trim().toLowerCase() === 'duration'
    );
    const minutesValue = Number(attribute?.numberValue ?? attribute?.stringValue ?? 0);
    return Number.isFinite(minutesValue) && minutesValue > 0 ? minutesValue * MS_PER_MINUTE : 0;
}

function addonFromItem(item: Square.CatalogObject.Item): ServiceAddon | null {
    const itemData = item.itemData;
    const variations = catalogVariations(item);
    const variation = variations[0];
    if (!itemData || !variation?.itemVariationData) return null;

    const squareDuration = numberValue(variation.itemVariationData.serviceDuration);
    return {
        id: item.id,
        name: itemData.name ?? 'Unnamed Addon',
        description: itemData.descriptionPlaintext ?? itemData.description ?? undefined,
        variationId: variation.id,
        version: numberValue(variation.version),
        price: numberValue(variation.itemVariationData.priceMoney?.amount),
        duration: squareDuration > 0 ? squareDuration : customDurationMs(variation),
        isActive: itemData.isArchived !== true,
    };
}

function addonFromCatalogObject(object: Square.CatalogObject): ServiceAddon | null {
    return object.type === 'ITEM' ? addonFromItem(object) : null;
}

function pickVariation(
    object: Square.CatalogObject,
    requestedId: string
): Square.CatalogObject.ItemVariation | null {
    if (object.type === 'ITEM_VARIATION') return object;
    if (object.type !== 'ITEM') return null;
    const variations = catalogVariations(object);
    return variations.find(variation => variation.id === requestedId)
        ?? variations.find(variation => variation.itemVariationData?.serviceDuration)
        ?? null;
}

const APPOINTMENT_STATUS: Record<Square.BookingStatus, string> = {
    PENDING: 'confirmed',
    ACCEPTED: 'confirmed',
    CANCELLED_BY_CUSTOMER: 'cancelled',
    CANCELLED_BY_SELLER: 'cancelled',
    DECLINED: 'cancelled',
    NO_SHOW: 'no-show',
};

function appointmentStatus(status: Square.BookingStatus | undefined): string {
    return status ? APPOINTMENT_STATUS[status] : 'confirmed';
}

export function getLocationId(): string {
    return squareLocationId();
}

export async function getServiceCategories(): Promise<ServiceCategory[]> {
    const categories: ServiceCategory[] = [];
    for await (const object of await client.catalog.list({ types: 'CATEGORY' })) {
        if (!object.id || object.type !== 'CATEGORY' || object.categoryData?.isTopLevel !== true) continue;
        categories.push({
            id: object.id,
            name: object.categoryData.name ?? 'Unnamed Category',
            isActive: true,
            updatedAt: object.updatedAt,
        });
    }
    return categories.sort((a, b) => a.name.localeCompare(b.name));
}

export async function getServicesByCategory(categoryId: string, forceRefresh = false): Promise<Service[]> {
    if (!forceRefresh) {
        const cached = servicesByCategoryCache.get(categoryId);
        if (cached) return cached;
    }

    const items: Square.CatalogObject.Item[] = [];
    let cursor: string | undefined;
    do {
        const result = await client.catalog.searchItems({
            categoryIds: [categoryId],
            productTypes: ['APPOINTMENTS_SERVICE'],
            cursor,
        });
        items.push(...(result.items ?? []).filter(
            (item): item is Square.CatalogObject.Item => item.type === 'ITEM'
        ));
        cursor = result.cursor;
    } while (cursor);

    const services = items.map(item => serviceFromItem(item)).filter(isPresent);
    return servicesByCategoryCache.set(categoryId, services);
}

export async function getServiceById(serviceId: string): Promise<Service | null> {
    const cached = serviceByIdCache.get(serviceId);
    if (cached) return cached;

    const { object } = await client.catalog.object.get({ objectId: serviceId });
    if (!object) return null;

    let service: Service | null = null;
    if (object.type === 'ITEM') {
        service = serviceFromItem(object);
    } else if (object.type === 'ITEM_VARIATION') {
        const parentId = object.itemVariationData?.itemId;
        const parent = parentId
            ? (await client.catalog.object.get({ objectId: parentId })).object
            : undefined;
        service = parent?.type === 'ITEM' ? serviceFromItem(parent, object.id) : null;
    }

    return service ? serviceByIdCache.set(serviceId, service) : null;
}


function staffDisplayName(teamMember: Square.TeamMember): string {
    const name = `${teamMember.givenName ?? ''} ${teamMember.familyName ?? ''}`.trim();
    return name === '' ? 'Staff member' : name;
}

export async function getStaffById(staffId: string): Promise<StaffMember | null> {
    const cached = staffByIdCache.get(staffId);
    if (cached) return cached;

    const [teamMemberResult, profileResult] = await Promise.all([
        client.teamMembers.get({ teamMemberId: staffId }),
        client.bookings.teamMemberProfiles.get({ teamMemberId: staffId }),
    ]);
    const teamMember = teamMemberResult.teamMember;
    const profile = profileResult.teamMemberBookingProfile;
    if (!teamMember || !profile) return null;

    const staffMember: StaffMember = {
        id: staffId,
        name: profile.displayName ?? staffDisplayName(teamMember),
        email: teamMember.emailAddress ?? undefined,
        phone: teamMember.phoneNumber ?? undefined,
        bio: profile.description ?? undefined,
        isActive: profile.isBookable === true && teamMember.status === 'ACTIVE',
        createdAt: teamMember.createdAt ?? new Date(0).toISOString(),
        updatedAt: teamMember.updatedAt,
    };
    return staffByIdCache.set(staffId, staffMember);
}

export async function getStaffMembers(variationId: string): Promise<StaffMember[]> {
    const cached = staffByVariationCache.get(variationId);
    if (cached) return cached;

    const { object } = await client.catalog.object.get({ objectId: variationId });
    const variation = object ? pickVariation(object, variationId) : null;
    const teamMemberIds = variation?.itemVariationData?.teamMemberIds ?? [];
    // One team member Square can't return (e.g. no booking profile) shouldn't hide everyone else
    const staff = await Promise.allSettled(teamMemberIds.map(getStaffById));
    const activeStaff = staff
        .map(result => result.status === 'fulfilled' ? result.value : null)
        .filter(isPresent)
        .filter(member => member.isActive);
    return staffByVariationCache.set(variationId, activeStaff);
}

export async function getAllAddons(): Promise<ServiceAddon[]> {
    const addonCategoryId = process.env.SQUARE_ADDON_CATEGORY_ID;
    if (!addonCategoryId) return [];

    const result = await client.catalog.search({
        query: {
            exactQuery: {
                attributeName: 'category_id',
                attributeValue: addonCategoryId,
            },
        },
        objectTypes: ['ITEM'],
    });
    return (result.objects ?? []).map(addonFromCatalogObject).filter(isPresent);
}

export async function getAddonsByIds(addonIds: string[]): Promise<ServiceAddon[]> {
    if (addonIds.length === 0) return [];
    const result = await client.catalog.batchGet({ objectIds: addonIds });
    return (result.objects ?? []).map(addonFromCatalogObject).filter(isPresent);
}

async function totalDurationMs(baseDurationMs: number, addonIds: string[] = []): Promise<number> {
    const addons = await getAddonsByIds(addonIds);
    return addons.reduce((total, addon) => total + addon.duration, baseDurationMs);
}

export async function checkTimeSlotAvailability(
    staffId: string,
    startTime: string,
    endTime: string,
    serviceId?: string
): Promise<boolean> {
    if (!serviceId || Date.parse(startTime) < Date.now()) return false;

    const service = await getServiceById(serviceId);
    if (!service) return false;

    const asUtc = (value: string) => value.endsWith('Z') ? value : `${value}Z`;
    const startMs = Date.parse(asUtc(startTime));
    const endMs = Math.max(Date.parse(asUtc(endTime)), startMs + 60 * MS_PER_MINUTE);

    const result = await client.bookings.searchAvailability({
        query: {
            filter: {
                startAtRange: {
                    startAt: new Date(startMs).toISOString(),
                    endAt: new Date(endMs).toISOString(),
                },
                locationId: squareLocationId(),
                segmentFilters: [{
                    serviceVariationId: service.variationId,
                    teamMemberIdFilter: { any: [staffId] },
                }],
            },
        },
    });

    return (result.availabilities ?? []).some(
        availability => availability.startAt != null && Date.parse(availability.startAt) === startMs
    );
}

interface AvailabilityParams {
    staffId: string;
    serviceId?: string;
    id?: string;
    variationId?: string;
    startDate: string;
    endDate: string;
    addonIds?: string[];
}

function availabilitySlot(availability: Square.Availability, durationMs: number, fallbackStaffId?: string): TimeSlot[] {
    if (!availability.startAt) return [];
    const segment = availability.appointmentSegments?.[0];
    const start = new Date(availability.startAt);
    const durationMinutes = segment?.durationMinutes ?? minutes(durationMs);
    const end = new Date(start.getTime() + durationMinutes * MS_PER_MINUTE);
    return [{
        startTime: start.toISOString(),
        endTime: end.toISOString(),
        available: true,
        staffId: segment?.teamMemberId ?? fallbackStaffId,
    }];
}

function uniqueStaffSlots(slots: TimeSlot[], staffMembers: StaffMember[]): TimeSlot[] {
    const staffNames = new Map(staffMembers.map(member => [member.id, member.name]));
    const uniqueByStart = new Map<string, TimeSlot>();
    for (const slot of slots) {
        if (slot.staffId && !uniqueByStart.has(slot.startTime)) {
            uniqueByStart.set(slot.startTime, { ...slot, staffName: staffNames.get(slot.staffId) });
        }
    }
    return Array.from(uniqueByStart.values()).sort((a, b) => a.startTime.localeCompare(b.startTime));
}

export async function getAvailableTimeSlotsInRange(params: AvailabilityParams): Promise<TimeSlot[]> {
    const catalogId = params.variationId ?? params.id ?? params.serviceId;
    if (!catalogId) return [];

    const service = await getServiceById(catalogId);
    if (!service) return [];

    const isAnyStaff = params.staffId === ANY_STAFF_ID;
    const staffMembers = isAnyStaff ? await getStaffMembers(service.variationId) : [];
    const staffIds = isAnyStaff ? staffMembers.map(member => member.id) : [params.staffId];
    if (staffIds.length === 0) return [];

    // Square rejects a range that starts in the past ("Bookings can only be made in the future"),
    // and a calendar month usually does, so search from now and keep the window at least a day long.
    const range = clinicDayRange(params.startDate, params.endDate);
    const rangeEndMs = Date.parse(range.endAt);
    const searchStartMs = Math.max(Date.parse(range.startAt), Date.now() + MS_PER_MINUTE);
    if (searchStartMs >= rangeEndMs) return [];
    const searchEndMs = Math.max(rangeEndMs, searchStartMs + 24 * 60 * MS_PER_MINUTE);

    const durationMs = await totalDurationMs(service.duration, params.addonIds);
    const result = await client.bookings.searchAvailability({
        query: {
            filter: {
                startAtRange: {
                    startAt: new Date(searchStartMs).toISOString(),
                    endAt: new Date(searchEndMs).toISOString(),
                },
                locationId: squareLocationId(),
                segmentFilters: [{
                    serviceVariationId: service.variationId,
                    teamMemberIdFilter: { any: staffIds },
                }],
            },
        },
    });

    const slots = (result.availabilities ?? [])
        .flatMap(availability => availabilitySlot(availability, durationMs, isAnyStaff ? undefined : params.staffId))
        .filter(slot => Date.parse(slot.startTime) < rangeEndMs);
    return isAnyStaff ? uniqueStaffSlots(slots, staffMembers) : slots;
}

function formatConsentFormResponses(responses: ConsentFormResponse[], maxLength = 3_800): string {
    const text = responses.flatMap(form => [
        form.formTitle,
        ...form.responses.map(response => `${response.question}: ${response.answer}`),
        '',
    ]).join('\n');

    return text.length <= maxLength
        ? text
        : `${text.slice(0, maxLength - 20)}\n[truncated]`;
}

async function findOrCreateCustomer(params: CreateAppointmentParams): Promise<string> {
    const existing = await client.customers.search({
        query: { filter: { emailAddress: { exact: params.clientEmail } } },
    });
    const existingId = existing.customers?.[0]?.id;
    if (existingId) return existingId;

    const names = params.clientName.trim().split(/\s+/);
    const created = await client.customers.create({
        givenName: names[0] ?? params.clientName,
        familyName: names.slice(1).join(' ') || undefined,
        emailAddress: params.clientEmail,
        phoneNumber: params.clientPhone,
    });
    if (!created.customer?.id) throw new Error('Failed to create Square customer');
    return created.customer.id;
}

async function saveCardOnFile(params: CreateAppointmentParams, customerId: string): Promise<void> {
    if (!params.paymentNonce) return;

    const result = await client.cards.create({
        idempotencyKey: randomUUID(),
        sourceId: params.paymentNonce,
        card: {
            customerId,
            cardholderName: params.clientName,
            referenceId: params.userId,
            billingAddress: { country: 'CA' },
        },
    });
    if (!result.card?.id) throw new Error('Failed to store payment method');
}

function segmentFor(
    variation: { variationId: string; version: number },
    durationMinutes: number,
    staffId: string
): Square.AppointmentSegment {
    return {
        durationMinutes,
        teamMemberId: staffId,
        serviceVariationId: variation.variationId,
        serviceVariationVersion: BigInt(variation.version),
    };
}

function addonSegment(addon: ServiceAddon, staffId: string): Square.AppointmentSegment | null {
    const durationMinutes = minutes(addon.duration);
    if (durationMinutes <= 0) return null;
    return segmentFor(addon, durationMinutes, staffId);
}

function sellerNotes(
    service: Service,
    variation: ServiceVariation,
    addons: ServiceAddon[],
    clientNotes: string | undefined,
    consentText: string
): string {
    const serviceLines = [
        `- ${service.name}${variation.name === 'Regular' ? '' : ` - ${variation.name}`} (${minutes(variation.duration)} min)`,
        ...(addons.length > 0 ? ['Add-ons:'] : []),
        ...addons.map(addon => `- ${addon.name} (${minutes(addon.duration)} min) - $${(addon.price / 100).toFixed(2)}`),
    ];
    const totalPrice = variation.price + addons.reduce((sum, addon) => sum + addon.price, 0);
    const totalMinutes = minutes(variation.duration + addons.reduce((sum, addon) => sum + addon.duration, 0));
    const details = [
        ...serviceLines,
        '',
        `Est. Total Price: $${(totalPrice / 100).toFixed(2)}`,
        `Est. Total Duration: ${totalMinutes} min`,
    ].join('\n');

    return [
        clientNotes,
        clientNotes ? '---' : undefined,
        details,
        '---',
        'CONSENT FORMS:',
        consentText,
    ].filter(isPresent).join('\n\n');
}

interface BookingInput {
    service: Service;
    variation: ServiceVariation;
    addons: ServiceAddon[];
    staff: StaffMember;
    durationMs: number;
}

async function bookingInput(params: CreateAppointmentParams): Promise<BookingInput> {
    const service = await getServiceById(params.serviceId);
    if (!service) throw new Error(`Service not found: ${params.serviceId}`);

    const variation = service.variations.find(candidate => candidate.id === service.variationId);
    if (!variation) throw new Error(`Service variation not found: ${service.variationId}`);

    const [addons, staff] = await Promise.all([
        getAddonsByIds(params.addons ?? []),
        getStaffById(params.staffId),
    ]);
    if (!staff) throw new Error(`Staff member not found: ${params.staffId}`);
    if ((params.addons ?? []).length !== addons.length) throw new Error('Failed to fetch details for all requested add-ons');

    return {
        service,
        variation,
        addons,
        staff,
        durationMs: variation.duration + addons.reduce((sum, addon) => sum + addon.duration, 0),
    };
}

async function assertSlotAvailable(params: CreateAppointmentParams, durationMs: number): Promise<void> {
    const endTime = new Date(Date.parse(params.startTime) + durationMs).toISOString();
    if (!await checkTimeSlotAvailability(params.staffId, params.startTime, endTime, params.serviceId)) {
        throw new SlotUnavailableError();
    }
}

export async function createAppointmentWithMultipleSegments(params: CreateAppointmentParams): Promise<Appointment> {
    const { service, variation, addons, staff, durationMs: appointmentDurationMs } = await bookingInput(params);
    await assertSlotAvailable(params, appointmentDurationMs);

    const customerId = await findOrCreateCustomer(params);
    await saveCardOnFile(params, customerId);

    const segments = [
        segmentFor({ variationId: variation.id, version: variation.version }, minutes(variation.duration), params.staffId),
        ...addons.map(addon => addonSegment(addon, params.staffId)).filter(isPresent),
    ];
    const consentText = formatConsentFormResponses(params.consentFormResponses ?? []);
    const bookingResult = await client.bookings.create({
        idempotencyKey: randomUUID(),
        booking: {
            locationId: squareLocationId(),
            startAt: params.startTime,
            customerId,
            appointmentSegments: segments,
            sellerNote: sellerNotes(service, variation, addons, params.notes, consentText),
            customerNote: '',
        },
    });
    const booking = bookingResult.booking;
    if (!booking?.id) throw new Error('Failed to create Square booking');

    const totalPrice = variation.price + addons.reduce((sum, addon) => sum + addon.price, 0);
    const totalDuration = minutes(appointmentDurationMs);
    const createdAt = booking.createdAt ?? new Date().toISOString();

    return {
        id: booking.id,
        clientName: params.clientName,
        clientEmail: params.clientEmail,
        clientPhone: params.clientPhone,
        serviceId: service.id,
        serviceName: service.name,
        variationVersion: variation.version,
        staffId: params.staffId,
        staffName: staff.name,
        startTime: params.startTime,
        status: appointmentStatus(booking.status),
        totalPrice,
        totalDuration,
        addons,
        notes: params.notes,
        consentFormResponses: [{
            formId: 'simplified',
            formTitle: 'Consent Forms Summary',
            responses: [{
                questionId: 'summary',
                question: 'Consent Form Responses',
                answer: consentText,
                timestamp: new Date().toISOString(),
            }],
        }],
        userId: params.userId,
        createdAt,
        updatedAt: booking.updatedAt ?? createdAt,
    };
}

export async function getAppointmentById(appointmentId: string): Promise<AppointmentConfirmation | null> {
    const { booking } = await client.bookings.get({ bookingId: appointmentId });
    if (!booking?.id) return null;

    const segments = booking.appointmentSegments ?? [];
    const serviceIds = segments.map(segment => segment.serviceVariationId).filter(isPresent);
    const firstStaffId = segments[0]?.teamMemberId;
    const [services, staff] = await Promise.all([
        Promise.all(serviceIds.map(getServiceById)),
        firstStaffId ? getStaffById(firstStaffId) : Promise.resolve(null),
    ]);
    const foundServices = services.filter(isPresent);

    return {
        id: booking.id,
        serviceIds,
        serviceNames: foundServices.map(service => service.name),
        staffId: firstStaffId ?? '',
        staffName: staff?.name ?? 'Unknown Staff',
        startTime: booking.startAt ?? '',
        status: appointmentStatus(booking.status),
        totalPrice: foundServices.reduce((sum, service) => sum + service.price, 0),
        totalDuration: segments.reduce((sum, segment) => sum + (segment.durationMinutes ?? 0), 0),
        notes: booking.sellerNote ?? undefined,
        createdAt: booking.createdAt ?? new Date(0).toISOString(),
        updatedAt: booking.updatedAt,
    };
}
