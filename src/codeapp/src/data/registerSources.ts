import { dataSourcesInfo } from "../../.power/schemas/appschemas/dataSourcesInfo";

// The SDK caches the first service's source map. Add these standard tables
// before any generated service runs, keeping CLI-generated definitions intact.
function register(name:string, primaryKey:string) {
  if (!(name in dataSourcesInfo)) {
    Object.assign(dataSourcesInfo, {[name]:{tableId:"", version:"", primaryKey, dataSourceType:"Dataverse", apis:{}}});
  }
}
register("tasks","activityid");
register("systemusers","systemuserid");
register("opportunities","opportunityid");
register("transactioncurrencies","transactioncurrencyid");
register("vox_alertrules","vox_alertruleid");
