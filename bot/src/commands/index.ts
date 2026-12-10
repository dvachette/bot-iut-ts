import * as repo from "./repo";
import * as ping from "./ping";
import * as send_edt_day from "./send_edt_day";
import * as send_edt_week from "./send_edt_week";
import * as broadcast from "./broadcast";
import * as permission from "./permission";
import * as role from "./role";
import * as select_group from "./groupButton";
import * as edt_config from "./edtConfig"
import * as config from "./configCommand"
import * as salle from "./salle"
import * as detection from "./detection"
import * as abonnement from "./abonnement"

export const commands = {
  ping,
  repo,
  send_edt_day,
  select_group,
  send_edt_week,
  broadcast,
  permission,
  role,
  edt_config,
  config,
  salle,
  detection,
  abonnement
};

