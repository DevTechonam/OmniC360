import { orpc } from '../lib/api';
export const service = {
 settings:orpc.service.settings.queryOptions,
 report:orpc.service.report.queryOptions,
 history:orpc.service.history.queryOptions,
 save:orpc.service.save.mutationOptions(),
 key:orpc.service.key(),
};
