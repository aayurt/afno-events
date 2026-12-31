import * as migration_20260210_080957 from './20260210_080957';
import * as migration_20260226_085456 from './20260226_085456';
import * as migration_20260725_123516 from './20260725_123516';
import * as migration_20260915_add_subscribers from './20260915_add_subscribers';
import * as migration_20260921_model3_organiser_approval from './20260921_model3_organiser_approval';
import * as migration_20261003_ticket_max_per_order from './20261003_ticket_max_per_order';
import * as migration_20261003_ticket_total_stock from './20261003_ticket_total_stock';
import * as migration_20261003_event_order_limits from './20261003_event_order_limits';
import * as migration_20261204_tenant_roles from './20261204_tenant_roles';
import * as migration_20261204_moderator_role from './20261204_moderator_role';
import * as migration_20261207_external_tickets from './20261207_external_tickets';
import * as migration_20261213_notification_inbox from './20261213_notification_inbox';
import * as migration_20261230_event_rich_description from './20261230_event_rich_description';

export const migrations = [
  {
    up: migration_20260210_080957.up,
    down: migration_20260210_080957.down,
    name: '20260210_080957',
  },
  {
    up: migration_20260226_085456.up,
    down: migration_20260226_085456.down,
    name: '20260226_085456'
  },
  {
    up: migration_20260725_123516.up,
    down: migration_20260725_123516.down,
    name: '20260725_123516'
  },
  {
    up: migration_20260915_add_subscribers.up,
    down: migration_20260915_add_subscribers.down,
    name: '20260915_add_subscribers'
  },
  {
    up: migration_20260921_model3_organiser_approval.up,
    down: migration_20260921_model3_organiser_approval.down,
    name: '20260921_model3_organiser_approval'
  },
  {
    up: migration_20261003_ticket_max_per_order.up,
    down: migration_20261003_ticket_max_per_order.down,
    name: '20261003_ticket_max_per_order'
  },
  {
    up: migration_20261003_ticket_total_stock.up,
    down: migration_20261003_ticket_total_stock.down,
    name: '20261003_ticket_total_stock'
  },
  {
    up: migration_20261003_event_order_limits.up,
    down: migration_20261003_event_order_limits.down,
    name: '20261003_event_order_limits'
  },
  {
    up: migration_20261204_tenant_roles.up,
    down: migration_20261204_tenant_roles.down,
    name: '20261204_tenant_roles'
  },
  {
    up: migration_20261204_moderator_role.up,
    down: migration_20261204_moderator_role.down,
    name: '20261204_moderator_role'
  },
  {
    up: migration_20261207_external_tickets.up,
    down: migration_20261207_external_tickets.down,
    name: '20261207_external_tickets',
  },
  {
    up: migration_20261213_notification_inbox.up,
    down: migration_20261213_notification_inbox.down,
    name: '20261213_notification_inbox',
  },
  {
    up: migration_20261230_event_rich_description.up,
    down: migration_20261230_event_rich_description.down,
    name: '20261230_event_rich_description',
  },
];
