import {orpc} from '../lib/api';
export const customers={list:orpc.customers.list.queryOptions,choices:orpc.customers.choices.queryOptions,save:orpc.customers.save.mutationOptions(),remove:orpc.customers.remove.mutationOptions(),key:orpc.customers.key()};
