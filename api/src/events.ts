import type { EventNotify } from '@erxes/core-contract';
import { sql } from 'drizzle-orm';
import type { z } from 'zod';
import { PLUGIN } from '#/config.ts';
import type { Tx } from '#/db/client.ts';

export interface RetailEvent {
  type: `${typeof PLUGIN}.${string}`;
  summary: string;
  payload: Record<string, string | number | boolean | null>;
  subjectType: 'customer' | 'company' | null;
  subjectId: string | null;
  entityType: `${typeof PLUGIN}.${string}`;
  entityId: string;
  notify: z.input<typeof EventNotify> | null;
  dedupeKey: string;
  actorUserId: string;
}

/** What happened to a record, published with core in the change's transaction. */
export const publishEvent = (tx: Tx, orgId: string, event: RetailEvent) =>
  tx.execute(sql`select core_publish_event(
    p_org_id => ${orgId},
    p_source => ${PLUGIN},
    p_type => ${event.type},
    p_payload => ${JSON.stringify(event.payload)}::jsonb,
    p_subject_type => ${event.subjectType},
    p_subject_id => ${event.subjectId},
    p_summary => ${event.summary},
    p_notify => ${event.notify ? JSON.stringify(event.notify) : null}::jsonb,
    p_dedupe_key => ${event.dedupeKey},
    p_actor_user_id => ${event.actorUserId},
    p_entity_type => ${event.entityType},
    p_entity_id => ${event.entityId}
  )`);
