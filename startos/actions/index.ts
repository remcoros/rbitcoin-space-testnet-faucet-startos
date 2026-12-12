import { sdk } from '../sdk'
import {
  ingress,
  provider,
  operator,
  previewPolicy,
  savePolicy,
} from './configure'
import {
  inspect,
  enable,
  pause,
  finishRecovery,
  retire,
  previewSweep,
  confirmSweep,
} from './operations'

export const actions = sdk.Actions.of()
  .addAction(ingress)
  .addAction(provider('github'))
  .addAction(provider('discord'))
  .addAction(provider('x'))
  .addAction(previewPolicy)
  .addAction(savePolicy)
  .addAction(inspect('status'))
  .addAction(pause)
  .addAction(enable)
  .addAction(operator)
  .addAction(inspect('reconcile'))
  .addAction(finishRecovery)
  .addAction(retire)
  .addAction(previewSweep)
  .addAction(confirmSweep)
