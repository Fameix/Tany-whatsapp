import "server-only";
import { sql } from "drizzle-orm";
import { postgresDb } from "@/lib/data/postgres-client";

export type SignInCodeDeliveries = { sent: number; delivered: number; read: number; failed: number };

/** Sign-in codes sent from this business's number in the last 7 days, each counted once by its furthest known result. */
export async function signInCodeDeliveries(businessId: string): Promise<SignInCodeDeliveries> {
  const { rows } = await postgresDb().execute<SignInCodeDeliveries>(sql`
    with codes as (
      select case
          when m.delivery_status = 'read' or coalesce(bool_or(e.status = 'read'), false) then 'read'
          when m.delivery_status = 'delivered' or coalesce(bool_or(e.status = 'delivered'), false) then 'delivered'
          when m.delivery_status = 'failed' or coalesce(bool_or(e.status = 'failed'), false) then 'failed'
          else 'sent'
        end as result
      from whatsapp_messages m
      join messaging_businesses b on b.id = m.messaging_business_id
      left join whatsapp_message_events e on e.messaging_business_id = m.messaging_business_id and e.meta_message_id = m.meta_message_id
      where b.legacy_business_id = ${businessId} and m.direction = 'outgoing'
        and m.payload->>'purpose' = 'sign_in_code' and m.created_at >= now() - interval '7 days'
      group by m.id, m.delivery_status
    )
    select count(*) filter (where result = 'sent')::int as sent,
      count(*) filter (where result = 'delivered')::int as delivered,
      count(*) filter (where result = 'read')::int as read,
      count(*) filter (where result = 'failed')::int as failed
    from codes`);
  return rows[0];
}
