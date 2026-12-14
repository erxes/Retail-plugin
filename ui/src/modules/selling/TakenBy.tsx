import { contactQueries, memberQueries } from '@erxes/core-contract/client';
import { ContactLink, MemberInline } from 'erxes-ui';

/** A shop's own order is placed by its customer in the portal: `customer:<core customer id>`. */
const SHOP_CUSTOMER = 'customer:';

/** Who took an order or moved it on: a member, or the shop's customer as core's contact. */
export const TakenBy = ({ id }: { id: string }) =>
  id.startsWith(SHOP_CUSTOMER) ? (
    <ContactLink
      contentType="core:customer"
      contentId={id.slice(SHOP_CUSTOMER.length)}
      contacts={contactQueries}
    />
  ) : (
    <MemberInline memberId={id} members={memberQueries} />
  );
