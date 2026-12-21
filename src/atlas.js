/**
 * Workflow Atlas — a small durable gate for DSH.
 * Pure module: runnable with node:test; Host wiring is installed by index.js.
 */
import { existsSync as exists, mkdirSync as mkdir, readFileSync as read, renameSync as rename, rmSync as rm, writeFileSync as write, copyFileSync as copy, openSync, closeSync, unlinkSync } from 'node:fs';
import { join, resolve, relative, dirname, isAbsolute } from 'node:path';
import { createHash, randomBytes, randomUUID } from 'node:crypto';

export const STAGES = ['align','branch','lead_review','human_plan','execute','deliver','retrospective','done'];
export const ROLES = ['chief-of-staff','planner','lead','reviewer','frontend','backend','module'];
export const MAX_READ = 64 * 1024;
export const MAX_FILE = 256 * 1024;
export const MAX_WRITES = 32;
export const MAX_TASKS = 64;
export const MAX_DEPTH = 2;

const hash = value => createHash('sha256').update(value).digest('hex');
export const sha = value => hash(Buffer.isBuffer(value) ? value : Buffer.from(value,'utf8'));
export const digest = value => sha(JSON.stringify(value));
export const now = () => new Date().toISOString();
export const clone = value => structuredClone(value);
export const word = (value, key, max = 16000) => {
  if (typeof value !== 'string' || !value.trim() || value.length > max) throw new Error(`${key} must be a non-empty string (max ${max})`);
  return value.trim();
};
export const words = (value,key,max = 80, allowEmpty = false) => {
  if (!Array.isArray(value) || value.length > max || value.some(x => typeof x !== 'string' || !x.trim() || x.length > max)) throw new Error(`${key} must be a bounded list of non-empty strings`);
  if (!allowEmpty && !value.length) throw new Error(`${key} must not be empty`);
  return [...new Set(value.map(x=>x.trim()))];
};
export const canonical = value => hash(JSON.stringify(canonicalize(value)));
function canonicalize(value) {
  if (Array.isArray(value)) return value.map(canonicalize);
  if (value && typeof value==='object') return Object.fromEntries(Object.keys(value).sort().map(k=>[k,canonicalize(value[k])]));
  return value;
}
export function workspacePath(value) {
  if (typeof value !== 'string' || !isAbsolute(value) || value.length > 2000) throw new Error('Configure an absolute existing workspace path');
  const p=resolve(value); if (!exists(p)) throw new Error('Workspace directory does not exist');
  return p;
}
export function normalizePath(value,allowDirectory=false) {
  if (typeof value !== 'string' || !value || value.includes('\0') || value.length > 500 || isAbsolute(value) || /^[a-zA-Z]:/.test(value)) throw new Error('Use a repository-relative path');
  const raw=value.replaceAll('\\','/'); const parts=[];
  for (const p of raw.split('/')) { if (!p||p==='.')continue; if(p==='..'){if(!parts.length)throw new Error('Path escapes workspace');parts.pop();}else parts.push(p); }
  if(!parts.length && !allowDirectory) throw new Error('A concrete file is required');
  if(/[*?[\]{}]/.test(raw))throw new Error('Patterns are not approved file scopes; expand explicit concrete paths');
  return parts.join('/');
}
export function within(path, scopes, directoryAllowed=false) { return scopes.some(s=> path.toLowerCase()===s.toLowerCase() || (directoryAllowed && (s==='.' || path.toLowerCase().startsWith(s.toLowerCase()+'/')))); }
export function disjoint(values) { return values.every((a,i)=> values.every((b,j)=> i===j || !(a.toLowerCase()===b.toLowerCase() || a.toLowerCase().startsWith(b.toLowerCase()+'/') || b.toLowerCase().startsWith(a.toLowerCase()+'/')))); }
export function statePath(dataDir,id) { return join(dataDir,'runs',`${id}.json`); }
export function loadRun(dataDir,id) {
  if(!/^[a-z0-9][a-z0-9-]{0,63}$/.test(id)) throw new Error('Invalid run id');
  const run=JSON.parse(read(statePath(dataDir,id),'utf8'));
  if(!run || run.format!==1) throw new Error('Unsupported run record');
  return run;
}
export function saveAtomic(file,content) {
  const parent=dirname(file); mkdir(parent,{recursive:true}); const tmp=`${file}.${process.pid}.${randomBytes(6).toString('hex')}.tmp`;
  write(tmp,content,{encoding:'utf8',flag:'wx'});
  try { if(exists(file)) { try { copy(file,file+'.last'); } catch{} } rename(tmp,file); } finally { if(exists(tmp))rm(tmp,{force:true}); }
}
export function saveRun(dataDir,run) {
  run.updatedAt=now(); saveAtomic(statePath(dataDir,run.id),JSON.stringify(run,null,2)+'\n');
  const ledger=join(dataDir,'ledger',`${String(run.revision).padStart(6,'0')}.json`);
  if(!exists(ledger)){ saveAtomic(ledger,JSON.stringify({revision:run.revision,at:run.updatedAt,run},null,2)+'\n'); }
  return run;
}
export function createRun({ title, workspace, contextRoot }) {
  const cwd=workspacePath(workspace);
  return {format:1,id:`atlas-${randomUUID().slice(0,12)}`,title:word(title,'title',240),workspace:cwd,contextRoot:contextRoot??null,createdAt:now(),updatedAt:now(),revision:1,stage:'align',tier:null,
    brief:{goal:'',acceptance:[],constraints:[],evidence:[],outOfScope:[],accepted:false,acceptedBy:null,acceptedAt:null},briefDraft:null,classification:null,laneState:[],lanes:[],planVersion:0,approval:null,reviewRuns:[],changes:[],deferred:null,delivery:null,approvalHistory:[],artifacts:[],incidents:[],workers:[],spawns:[],lastHumanMessageSeq:0};
}
export function bump(run, expected) {
  if(expected!==undefined && expected!==run.revision)throw new Error(`Revision conflict (got ${expected}, current ${run.revision})`);
  run.revision++;
}
export function editBrief(run,patch,expected) {
  bump(run,expected);
  if(run.stage==='align'){
    const b=clone(run.brief);
    for(const k of ['goal','acceptance','constraints','evidence','outOfScope'])if(patch[k]!==undefined)b[k]=patch[k];b.accepted=false;b.acceptedBy=null;b.acceptedAt=null;b.confirmed=null;run.brief=b;run.briefDraft=null;run.approval=null;return run;
  }
  if(run.deferred || ['execute','deliver','retrospective','done'].includes(run.stage))throw new Error('Brief is frozen; use a change request with fresh planning and approval');
  const next={...run.brief};for(const k of ['goal','acceptance','constraints','evidence','outOfScope'])if(patch[k]!==undefined)next[k]=patch[k];
  const prior=clone(run.brief);prior.accepted=false;prior.acceptedBy=null;prior.acceptedAt=null;prior.confirmed=null;
  run.brief=next;run.briefDraft=null;run.approval=null;run.planVersion=0;
  for(const lane of run.lanes){lane.invalidations??=[];lane.invalidations.push(prior);lane.status='stale';}
  run.stage='align';return run;
}
export function validateBriefInput(b) {
  word(b.goal,'goal',12000); words(b.acceptance,'acceptance'); words(b.constraints??[],'constraints',80,true); words(b.evidence??[],'evidence',80,true); words(b.outOfScope??[],'outOfScope',80,true);
  return clone(b);
}
export function previewBrief(run,expected) {
  bump(run,expected); if(run.stage!=='align')throw new Error('Cannot preview a frozen brief'); validateBriefInput(run.brief);
  run.brief.confirmed=false;run.brief.accepted=false;run.briefDraft=clone(run.brief);run.briefDraft.accepted=false;run.briefDraft.confirmed=false;
  return run;
}
export function briefConfirmation(run){ if(!run.briefDraft)throw new Error('Preview the brief first');return {runId:run.id,briefDigest:digest(run.briefDraft),request:'Confirm the brief goal, scope, acceptance, constraints and evidence in your own message'} ; }
export function confirmBrief(run,{expected,actor,directive,messageSeq}) {
  bump(run,expected);if(run.stage!=='align'||!run.briefDraft||digest(run.brief) !== digest(run.briefDraft))throw new Error('Preview a fresh brief first');
  if(actor!=='human'||directive!==run.id)throw new Error('Only a fresh explicit human message can confirm the brief');
  validateBriefInput(run.brief);run.brief.confirmed=true;run.brief.accepted=true;run.brief.acceptedBy='human';run.brief.acceptedAt=now();run.approval=null;run.approvalHistory.push({kind:'brief',digest:digest(run.brief),at:run.brief.acceptedAt,actor:'human',...(Number.isInteger(messageSeq)?{messageSeq}:{})});run.stage='branch';return run;
}
export function classify(run,{tier,lanes,expected}) {
  bump(run,expected);if(run.stage!=='align' && run.stage!=='branch')throw new Error('A fresh plan is required after changes or delivery');if(!run.brief.confirmed && run.stage==='align')throw new Error('Confirm brief first');
  if(run.stage==='branch'&&run.lanes.length&&!run.brief.confirmed)throw new Error('Brief must be reconfirmed');
  if(!['full','light'].includes(tier))throw new Error('Tier must be full or light');
  if(!Array.isArray(lanes)||!lanes.length||lanes.length>24)throw new Error('At least one lane, at most 24');
  const ids=new Set();const parsed=lanes.map(l=>{
    const id=word(l.id,'lane',48);if(!/^[a-z][a-z0-9-]*$/.test(id)||ids.has(id))throw new Error('Lane ids must be unique lowercase identifiers');ids.add(id);
    if(!ROLES.includes(l.role))throw new Error('Unknown role'); if(l.role==='planner'||l.role==='chief-of-staff')throw new Error('Planner is a plan-only child; chief-of-staff is the main. Implementers are frontend/backend/module and lead is an integrator');
    const scope=words(l.scope??[],'lane scope',120);for(const s of scope)normalizePath(s,true);
    return {...l,id,scope,status:'pending',invalidations:[],plan:null,review:null,dispatch:null,inFlight:false};
  });
  if(parsed.some(l=>l.role==='lead')&&!parsed.some(l=>l.role!=='lead'))throw new Error('Lead requires upstream lanes');
  if(tier==='light'&&parsed.length!==1||tier==='light'&&parsed[0].role!=='frontend'&&parsed[0].role!=='module')throw new Error('Light tier implements one frontend or module lane; use a new run for wider scope');
  if(tier==='full'&&(!parsed.some(l=>l.role==='lead')||!parsed.some(l=>l.role!=='lead')))throw new Error('Full tier requires one lead lane plus at least one implementing lane; use light for a single contained lane');
  const impl=parsed.filter(l=>l.role!=='lead').flatMap(l=>l.scope);
  if(parsed.some(l=>l.scope.some(s=>s==='.')))throw new Error('Do not grant a whole-repository write scope');
  for(let i=0;i<parsed.length;i++)for(let j=i+1;j<parsed.length;j++)if(!disjoint([...parsed[i].scope,...parsed[j].scope]))throw new Error('Lane scopes must be disjoint before parallel planning');
  run.tier=tier;run.lanes=parsed;run.classification={tier,reason:word(run.classification?.reason??'Classified after user brief', 'classification', 800)};run.laneState=parsed.map(()=> 'pending');run.planVersion=0;run.approval=null;run.stage='branch';return run;
}
export function setPlan(run,{laneId,plan,expected,revise=false}) {
  bump(run,expected);const lane=run.lanes.find(l=>l.id===laneId);if(!lane||(run.stage!=='branch'&&!(revise&&run.stage==='lead_review')))throw new Error('Unknown lane or stage');
  if(lane.plan&&!revise&&lane.status!=='changes-requested')throw new Error('Lane already has a current plan; pass revise:true to replace it');
  const normalized=normalizePlan(plan,run,lane);lane.plan={version:(lane.plan?.version??0)+1,...normalized};lane.status='planned';lane.review=null;lane.dispatch=null;
  if(lane.role!=='lead'){
    // The integrated plan was based on the previous branch plans. It must be
    // regenerated after any branch plan changes; unrelated branch reviews stay valid.
    const lead=run.lanes.find(l=>l.role==='lead');
    if(lead?.plan){lead.status='changes-requested';if(lead.review?.outcome!=='changes')lead.review=null;}
  }
  run.stage = 'branch';
  return run;
}
export const CROSS_CUTTING = Object.freeze(['contract','dependencies','risk','cost','acceptance']);
export function normalizePlan(plan,run,lane) {
  word(plan.summary,'plan summary',12000);const approach=typeof plan.approach==='string'?plan.approach.slice(0,12000):'';
  if(plan.questions===undefined||!Array.isArray(plan.questions))throw new Error('Open questions must be an explicit array; use the fixed phrase if there are none');
  for(const q of plan.questions)if(typeof q!=='string'||!q.trim())throw new Error('Questions must be non-empty strings');
  // 计划范围与 classify 的 lane scope 同为仓库相对路径，使用相同的单条路径上限；
  // 默认 80 字符会误拒绝真实存在的长路径（例如 .../feature/playlist/PlaylistViewModel.kt）。
  const scope=plan.scope===undefined?(lane.role==='lead'?[]:clone(lane.scope)):words(plan.scope,'plan scope',120);for(const s of scope)normalizePath(s);
  if(lane.role!=='lead'){if(!scope.length||scope.some(s=>!within(s,lane.scope)))throw new Error('Plan write scope must stay inside approved lane scope');}
  else if(!disjoint([...new Set(run.lanes.flatMap(l=>l.role==='lead'?l.scope:l.scope))]))throw new Error('Scopes must be disjoint');
  const out={summary:plan.summary,approach,scope,questions:plan.questions,evidence:words(plan.evidence??[],'evidence',500,true),deps:words(plan.deps??[],'deps',100,true),tests:words(plan.tests??[],'tests',500,true)};
  if(lane.role==='lead'){
    const check={...plan};
    if(check.contributions!==undefined)out.contributions=words(check.contributions,'contributions',24);
    if(check.dependencies!==undefined)out.dependencies=words(check.dependencies,'dependencies',100,true);
    // Central normalized contracts remain explicit, never silently inferred by the runtime.
    out.cross={contract:plan.contract??null,risk:plan.risk??null,cost:plan.cost??null,acceptance:plan.acceptance??null};
  }
  return out;
}
export function leadReady(run) {
  if(run.stage!=='branch')throw new Error('Not in planning stage');
  if(run.lanes.some(l=>!l.plan||l.status==='changes-requested'||l.status==='stale'))throw new Error('Replan stale/current lanes before integration');
  const lead=run.lanes.find(l=>l.role==='lead');
  if(lead && run.lanes.some(l=>l.id!==lead.id) && !lead.plan.contributions)throw new Error('Lead plan must identify all normalized lane contributions');
  return lead;
}
export function integrateLead(run,{expected,plan,laneId,cross}){
  bump(run,expected);const lead=run.lanes.find(l=>l.role==='lead'&&(laneId===undefined||l.id===laneId));if(!lead)throw new Error('Lead lane missing');if(!['branch','lead_review'].includes(run.stage))throw new Error('Not in planning stage');
  const merged={...plan,...cross};const l={...lead,role:'lead',scope:[]};const p=normalizePlan(merged,run,l);
  if(run.lanes.some(l=>l.plan&&l.id!==lead.id)&&!p.contributions)throw new Error('Contributions required');
  if(p.contributions){const ids=run.lanes.map(x=>x.id).filter(x=>x!==lead.id).sort(),real=[...new Set(p.contributions)].sort();if(JSON.stringify(ids)!==JSON.stringify(real)||p.contributions.length!==real.length)throw new Error('Each branch must appear in contributions exactly once');}
  lead.plan={version:(lead.plan?.version??0)+1,...p};lead.status='planned';lead.review=null;lead.dispatch=null;run.stage='lead_review';return run;
}
export function acceptReview(run,{laneId,review,expected}) {
  bump(run,expected);const lane=run.lanes.find(l=>l.id===laneId);
  const version=lane.plan?.version;
  const reviewing=(run.stage==='lead_review'||run.stage==='branch')&&lane&&(lane.role!=='lead'||lane.plan?.contributions?.length);
  if(!reviewing||!lane?.plan||!Number.isInteger(review.version)||review.version!==version)throw new Error('Review must target current lane plan version');
  lane.review={version,outcome:review.outcome,actor:word(review.actor,'reviewer',240),source:review.source==='spawned'?'spawned':'authored',findings:words(review.findings??[],'findings',2000,true),checks:words(review.checks??[],'checks',2000,true),at:now()};
  if(review.mode==='advisory')return run;
  if(review.outcome==='changes'){
    lane.status='changes-requested';
    if(lane.role!=='lead'){
      // A changed branch makes an existing integration stale; independent lanes
      // keep their plans and valid pass reviews instead of all being restarted.
      const lead=run.lanes.find(l=>l.role==='lead');
      if(lead?.plan){lead.status='changes-requested';if(lead.review?.outcome!=='changes')lead.review=null;}
    }
    run.stage='branch';run.planVersion=0;run.approval=null;return run;
  }
  if(review.outcome!=='pass')throw new Error('Reviewer verdict must be pass, changes or advisory');
  if(review.actor===lane.assign?.label)throw new Error('Reviewer cannot be the same live identity as implementer');
  const required=run.lanes.filter(l=>l.role!=='lead');
  const integrated=run.lanes.find(l=>l.role==='lead');
  const reviewed=l=>l.review?.outcome==='pass'&&l.review?.version===l.plan?.version&&Boolean(l.review?.actor);
  const ready=required.every(l=>l.plan&&reviewed(l)&&l.status!=='changes-requested'&&!(review.outcome==='changes'&&l.id===laneId));
  const integrateReady=run.tier!=='full'||required.length===0||Boolean(integrated?.plan?.scope?.length>0&&integrated.plan?.contributions?.length>0&&integrated.status!=='changes-requested'&&reviewed(integrated));
  if(review.outcome!=='changes'&&ready&&integrateReady){
    run.planVersion++;
    run.approval={version:run.planVersion,digest:digest(run.lanes.map(l=>({id:l.id,scope:l.scope,plan:l.plan,review:l.review}))),brief:digest(run.brief),at:now()};
    run.stage='human_plan';
  }else{
    run.approval=null;
    run.stage=ready?'lead_review':'branch';
  }
  return run;
}
export function isFinal(lane,run) {
  if(lane.plan?.scope?.length)return true;
  const lead=run.lanes.find(l=>l.role==='lead');return lane.role==='frontend'&&Boolean(lead?.plan?.scope?.some(s=>s.startsWith('frontend/')||s===lane.scope[0]))||lane.role==='backend'&&Boolean(lead?.plan?.scope?.some(s=>s.startsWith('backend/')||s===lane.scope[0]));
}
export function rejectReview(run,{expected,reason}) {
  bump(run,expected);if(run.stage!=='branch'&&run.stage!=='lead_review')throw new Error('No review pending');word(reason,'reason',16000);run.approval=null;run.stage='branch';for(const l of run.lanes){l.status='changes-requested';l.review=null;}run.planVersion=0;return run;
}
export function rejection(run,{expected,reason}) {
  bump(run,expected);if(run.stage==='align'||run.stage==='done')throw new Error('No plan to reject');word(reason,'reason',4000);
  if(run.lanes.length){for(const l of run.lanes)l.status='changes-requested';run.approval=null;run.stage='branch';return run;}
  run.stage='align';run.approval=null;return run;
}
export function approvePlan(run,{expected,actor,directive,reason,messageSeq}) {
  bump(run,expected);if(run.stage!=='human_plan'||!run.approval)throw new Error('A reviewed, digest-bound plan must be awaiting approval');
  if(actor!=='human'||directive!==`${run.approval.version}:${run.approval.digest}`)throw new Error('Human must send the exact displayed plan version and digest in a new message');word(reason,'reason',2000);
  if(digest(run.lanes.map(l=>({id:l.id,scope:l.scope,plan:l.plan,review:l.review})))!==run.approval.digest||digest(run.brief)!==run.approval.brief)throw new Error('Plan or brief changed after review');
  run.approvalHistory.push({kind:'plan',digest:run.approval.digest,version:run.approval.version,at:now(),actor:'human',reason,...(Number.isInteger(messageSeq)?{messageSeq}:{})});
  if(run.deferred){run.deferred.status='replanned';run.incidents=run.incidents.filter(i=>i.id!==run.deferred.id);run.deferred=null;}
  run.stage='execute';
  return run;
}
export function checkpointFor(run,lane,scope,reviewVersion){
  const d=digest({brief:digest(run.brief),laneId:lane.id,version:lane.plan.version,scope,changed:lane.review?.version===reviewVersion&&lane.review.actor&&lane.status});
  return {id:randomUUID(),digest:d,scope,reviewVersion,at:now()};
}
export function markDispatched(run,{laneId,scope,expected,reviewVersion}) {
  bump(run,expected);const lane=run.lanes.find(l=>l.id===laneId);if(run.stage!=='execute'||!lane||!run.approval)throw new Error('Current approved plan required');
  if(lane.role==='lead')throw new Error('Lead integrates; no worker dispatch for the lead lane');
  scope=Array.isArray(scope)?scope.map(p=>normalizePath(p)):[];if(!scope.length)throw new Error('Specify at least one approved concrete file');
  if(!isFinal(lane,run))throw new Error('Lane has no executable write scope yet; Lead must map it');
  if(scope.some(p=>!within(p,lane.plan.scope)))throw new Error('Dispatch scope cannot widen approved scope');if(!disjoint([...scope,...run.lanes.filter(l=>l.id!==lane.id).flatMap(l=>l.dispatch?.active?l.dispatch.scope:[])]))throw new Error('Cannot dispatch overlapping writers');
  if(!scope.some(p=>lane.plan.scope.includes(p)))throw new Error('A concrete approved file is required');
  const version=reviewVersion??lane.review?.version;
  if(lane.review?.outcome!=='pass'||version!==lane.plan.version)throw new Error('Current lane review required');
  if(scope.some(p=>!within(p,reviewedScope(run,lane))))throw new Error('Scope must be reviewed before dispatch');if(lane.dispatch?.active)throw new Error('Finish or return existing writer first');
  lane.dispatch={...checkpointFor(run,lane,scope,version),active:true};lane.status='dispatched';return run;
}
export function reviewedScope(run,lane) {
  if(lane.review?.version===lane.plan.version)return lane.plan.scope;
  const lead=run.lanes.find(l=>l.role==='lead');if(lead?.review?.version===lead.plan?.version&&lead.plan.scope?.length&&lead.plan.contributions?.includes(lane.id))return lane.plan.scope;
  return [];
}
export function recordWorkerResult(run,{laneId,result,report,expected}) {
  bump(run,expected);const lane=run.lanes.find(l=>l.id===laneId);if(!lane?.dispatch?.active||run.stage!=='execute')throw new Error('No active delegation');
  if(result!=='return'&&result!=='accept')throw new Error('Outcome must be return or accept');
  if(typeof report?.summary!=='string'||report.summary.trim()==='')throw new Error('A summary artifact is required');
  const changed=words(report.changed??[],'changed',160,true);
  if(report.failedChecks?.length&&result==='accept')throw new Error('Failed checks must be returned first');
  lane.lastReport={result,summary:report.summary,changed,failedChecks:report.failedChecks??[],unresolved:report.unresolved??[],digest:digest(report),at:now()};
  lane.dispatch.active=false;lane.status=result==='accept'?'accepted':'returned';return run;
}
export function deliver(run,{expected,artifact,changed,tests,evidence,unresolved}) {
  bump(run,expected);if(run.stage!=='execute')throw new Error('No approved execution');
  const impl=run.lanes.filter(l=>l.role!=='lead');
  if(!impl.length||impl.some(l=>isFinal(l,run)&&(l.dispatch?.active||l.status!=='accepted')))throw new Error('Every active lane must be accepted and have no running worker');
  if(!artifact?.path||!exists(resolve(run.workspace,normalizePath(artifact.path))))throw new Error('Deliverable artifact must exist in workspace');
  words(changed??[],'changed');words(tests??[],'test evidence');words(evidence??[],'evidence');
  run.delivery={artifact:{path:normalizePath(artifact.path),...artifact},changed:words(changed,'changed',160,true),tests:words(tests,'tests',100),evidence:words(evidence,'evidence',100),unresolved:words(unresolved??[],'unresolved',100,true),at:now(),approved:false};
  run.approvalHistory.push({kind:'deliver',digest:digest(run.delivery),at:now(),actor:'main'});run.stage='deliver';return run;
}
export function deliveryDigest(run){return digest(run.delivery);}
export function confirmDelivery(run,{expected,actor,directive,reason,outcome,messageSeq}) {
  bump(run,expected);if(run.stage!=='deliver'||actor!=='human'||!['accept','return'].includes(outcome))throw new Error('Human delivery confirmation needed');
  if(directive!==deliveryDigest(run))throw new Error('Delivery changed; new human digest required');word(reason,'reason',2000);
  run.delivery.approved=outcome==='accept';run.delivery.reason=reason;run.approvalHistory.push({kind:'delivery',digest:deliveryDigest(run),at:now(),actor:'human',outcome,reason,...(Number.isInteger(messageSeq)?{messageSeq}:{})});
  if(outcome==='accept')run.stage='retrospective';else {run.stage='execute';for(const l of run.lanes)if(l.role!=='lead')l.status='returned';}
  return run;
}
export function closeRetrospective(run,{expected,note,rules,actions}) {
  bump(run,expected);if(run.stage!=='retrospective'||!run.delivery?.approved)throw new Error('Requires human delivery acceptance');
  word(note,'note',12000);const rule=words(rules,'rules',80);const tasks=words(actions,'actions',80);
  run.retrospective={note,rules:rule,actions:tasks,at:now()};run.approvalHistory.push({kind:'retrospective',at:now(),actor:'main'});run.stage='done';return run;
}
export function requestChange(run,{expected,title,reason,scope,actor='main'}) {
  bump(run,expected);if(run.deferred)throw new Error('A change is already pending');
  if(!['execute','deliver','retrospective','done'].includes(run.stage))throw new Error('Only approved work can receive a change request');
  if(run.lanes.some(l=>l.dispatch?.active))throw new Error('A worker is still running; finish or return it before requesting a change');
  const normalized=words(scope,'scope',120).map(x=>normalizePath(x,true));
  const intersects=l=>l.role==='lead'||l.scope.some(s=>normalized.some(t=>s.toLowerCase()===t.toLowerCase()||s.toLowerCase().startsWith(t.toLowerCase()+'/')||t.toLowerCase().startsWith(s.toLowerCase()+'/')))||(l.plan?.scope??[]).some(p=>normalized.some(t=>p.toLowerCase()===t.toLowerCase()||p.toLowerCase().startsWith(t.toLowerCase()+'/')));
  const affected=run.lanes.filter(intersects);
  if(!affected.some(l=>l.role!=='lead'))throw new Error('Name at least one file or directory owned by an implementing lane');
  const change={id:randomUUID(),title:word(title,'title',240),reason:word(reason,'reason',4000),scope:normalized,actor:word(actor,'actor',240),at:now(),affected:affected.map(l=>l.id)};
  for(const l of affected){l.status='changes-requested';l.review=null;l.dispatch=null;l.lastReport=null;}
  run.changes.push(change);run.incidents.push({kind:'change-pending',id:change.id,at:now()});run.deferred=change;run.delivery=null;run.approval=null;run.stage='branch';
  return run;
}
export function nextAction(run) {
  if(run.stage==='align')return run.briefDraft?'Confirm the brief in your own message, then classify':'Fill and preview the brief';
  if(run.stage==='branch'){
    if(run.deferred)return 'Replan and review affected lanes; integrate';
    const pending=run.lanes.filter(l=>l.role!=='lead'&&(!l.plan||l.status==='changes-requested'||l.status==='stale')).map(l=>l.id);
    const lead=run.lanes.find(l=>l.role==='lead');
    if(pending.length)return `Plan or revise only affected lanes (${pending.join(', ')}), then review them and integrate the Lead plan`;
    if(lead?.plan&&lead.status==='changes-requested')return 'Branch plans are current; re-integrate the Lead plan, then review it';
    return 'Review current branch plans; integrate the Lead plan after they pass';
  }
  if(run.stage==='lead_review'){
    const lead=run.lanes.find(l=>l.role==='lead');
    if(lead?.plan&&lead.status==='changes-requested')return 'Re-integrate the Lead plan from the current branch plans, then review it';
    return lead?.plan?'Review the integrated Lead plan before human approval':'Branch plans passed review; integrate the Lead plan';
  }
  if(run.stage==='human_plan')return 'User must confirm the exact plan version and digest';
  if(run.stage==='execute')return 'Dispatch only approved scope; inspect evidence, accept or return work';
  if(run.stage==='deliver')return 'User must confirm the delivery digest';
  if(run.stage==='retrospective')return 'Close with concrete rules and actions to enforce';
  return 'Done; future change requires reopening and fresh approval';
}
