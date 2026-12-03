/** The hotel's name above a screen, or "2 hotels" in the app's language for staff of more than one. Empty until the bookings have arrived. */
export function hotelHeading(inbox: { property: { name: string }; hotel_count: number } | undefined, t: (key: string, options: Record<string, unknown>) => string): string {
  if (!inbox) return '';
  return inbox.hotel_count > 1 ? t('partner.hotels_count', { count: inbox.hotel_count }) : inbox.property.name;
}
