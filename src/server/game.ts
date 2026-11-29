import { createHash, randomUUID } from 'node:crypto';
import { ActionKind, AttemptStatus, EndReason, Prisma, PrismaClient } from '@prisma/client';
import { db } from './db';
import { scoreEdge,scoreConfidence,orderStep,highLowStep,countReward } from '../domain/scoring';
import { publicRewardLadder } from '../domain/reward-ladder';
import { belgradeDate } from './calendar';

type RewardRules={metric:'COUNT'|'PERCENT_BPS'|'ABS_UNITS';minCountBands?:[number,number][];bands?:[number,number][];fallback?:number};
type Config={pickCount?:number;target?:string;unit?:string;direction?:'ABSOLUTE'|'UNDER_ONLY'|'ASC'|'DESC';minSelect?:number;referenceLabel?:string;referenceValue?:string;maxSteps?:number};
type State={acceptedOptionIds:string[];step:number;potentialReward:number};
const safeOption=(o:{id:string;label:string;sortOrder:number})=>({id:o.id,label:o.label,sortOrder:o.sortOrder});
type ReviewOption={id:string;label:string;sortOrder:number;numericValue:bigint|null;correctFlag:boolean|null;orderRank:number|null;explanation:string|null};
type ReviewAction={kind:string;payload:Prisma.JsonValue};
function answerReview(mode:string,options:ReviewOption[],config:Config,explanation:string,actions:ReviewAction[],acceptedOptionIds:string[]){
 const chosen=(ids:string[])=>ids.map(id=>options.find(option=>option.id===id)).filter((option):option is ReviewOption=>Boolean(option)).map(option=>({id:option.id,label:option.label,value:option.numericValue?.toString()??null,explanation:option.explanation}));
 const submitted=actions.filter(action=>action.kind==='SUBMIT_SELECTION').at(-1)?.payload;
 const submittedIds=submitted&&typeof submitted==='object'&&!Array.isArray(submitted)&&Array.isArray(submitted.optionIds)?submitted.optionIds.filter((id):id is string=>typeof id==='string'):[];
 let details:Record<string,unknown>={};
 if(mode==='EDGE'){
  const answers=chosen(submittedIds);const total=answers.reduce((sum,option)=>sum+BigInt(option.value??'0'),0n);
  details={selected:answers,total:total.toString(),target:config.target??null,unit:config.unit??null,direction:config.direction??'ABSOLUTE'};
 }else if(mode==='CONFIDENCE'){
  details={selected:chosen(submittedIds),correct:options.filter(option=>option.correctFlag===true).map(option=>({id:option.id,label:option.label,explanation:option.explanation})),allCorrect:submittedIds.length>0&&submittedIds.every(id=>options.find(option=>option.id===id)?.correctFlag===true)};
 }else if(mode==='ORDER'){
  const picks=actions.filter(action=>action.kind==='PICK_NEXT').map(action=>{const payload=action.payload;const id=payload&&typeof payload==='object'&&!Array.isArray(payload)&&typeof payload.optionId==='string'?payload.optionId:'';return options.find(option=>option.id===id)}).filter((option):option is ReviewOption=>Boolean(option));
  const correctOrder=options.slice().sort((a,b)=>config.direction==='DESC'?(b.orderRank??0)-(a.orderRank??0):(a.orderRank??0)-(b.orderRank??0));
  details={selected:picks.map((option,index)=>({id:option.id,position:index+1,label:option.label,correctPosition:correctOrder.findIndex(item=>item.id===option.id)+1})),correct:correctOrder.map((option,index)=>({id:option.id,label:option.label,position:index+1})),direction:config.direction??'ASC'};
 }else if(mode==='HIGH_LOW'){
  const comparisons=actions.filter(action=>action.kind==='COMPARE').map((action,index)=>{const payload=action.payload;const choice=payload&&typeof payload==='object'&&!Array.isArray(payload)&&typeof payload.choice==='string'?payload.choice:'';const option=options[index];if(!option)return null;const actual=(option.numericValue??0n)>BigInt(config.referenceValue??'0')?'GREATER':'LESS';return{id:option.id,label:option.label,value:option.numericValue?.toString()??null,chosen:choice,correct:actual,wasCorrect:choice===actual}}).filter(Boolean);
  details={comparisons,referenceLabel:config.referenceLabel??'Referentna vrednost',referenceValue:config.referenceValue??null,unit:config.unit??null};
 }
 return {mode,details,explanation,acceptedOptionIds};
}
export async function startAttempt(userId:string,challengeId:string,client:PrismaClient=db){for(let retry=0;retry<4;retry++){try{return await client.$transaction(async tx=>{
 const account=await tx.user.findUnique({where:{id:userId},select:{status:true}});if(!account||account.status!=='ACTIVE')throw new Error('ACCOUNT_INACTIVE');
 const nowRows=await tx.$queryRaw<{now:Date;dayEnd:Date}[]>`SELECT clock_timestamp() AS now, ((date_trunc('day', clock_timestamp() AT TIME ZONE 'Europe/Belgrade') + interval '1 day') AT TIME ZONE 'Europe/Belgrade') AS "dayEnd"`;
 const now=nowRows[0].now,dayEnd=nowRows[0].dayEnd;
 const challenge=await tx.challenge.findUnique({where:{id:challengeId},include:{dailySet:{include:{season:true}},options:{orderBy:{sortOrder:'asc'}}}});
 if(!challenge||challenge.dailySet.status!=='PUBLISHED'||challenge.dailySet.season.status!=='PUBLISHED'||challenge.dailySet.playDate.toISOString().slice(0,10)!==belgradeDate(now))throw new Error('NOT_AVAILABLE');
 await tx.$queryRaw`SELECT id FROM daily_sets WHERE id=${challenge.dailySetId}::uuid FOR UPDATE`;
 const existing=await tx.attempt.findUnique({where:{userId_challengeId:{userId,challengeId}}});if(existing)return {attempt:existing,challenge};
 const prior=await tx.attempt.count({where:{userId,seasonId:challenge.seasonId,status:{in:['COMPLETED','FAILED','EXPIRED','ABANDONED']},challenge:{dailySetId:challenge.dailySetId,position:{lt:challenge.position}}}});
 if(prior!==challenge.position-1)throw new Error('OUT_OF_ORDER');
 if(challenge.position>4){const first=await tx.attempt.count({where:{userId,challenge:{dailySetId:challenge.dailySetId,position:{lte:4}},status:{in:['COMPLETED','FAILED','EXPIRED','ABANDONED']}}});if(first!==4)throw new Error('HALF_LOCKED');}
 const playerState=await tx.dailyPlayerState.findUnique({where:{userId_dailySetId:{userId,dailySetId:challenge.dailySetId}}});
 const jokerUsed=playerState?.jokerPosition===challenge.position&&!playerState.jokerUsedAt;
 if(jokerUsed)await tx.dailyPlayerState.update({where:{userId_dailySetId:{userId,dailySetId:challenge.dailySetId}},data:{jokerUsedAt:now}});
 const expiresAt=new Date(Math.min(now.getTime()+challenge.timeLimitSec*1000,dayEnd.getTime()));
 const attempt=await tx.attempt.create({data:{userId,challengeId,seasonId:challenge.seasonId,jokerUsed,startedAt:now,expiresAt,stateJson:{acceptedOptionIds:[],step:0,potentialReward:0}}});return {attempt,challenge};
},{isolationLevel:'Serializable'});}catch(error){const code=(error as {code?:string}).code;if((code==='P2034'||code==='P2002')&&retry<3){await new Promise(r=>setTimeout(r,10*(retry+1)));continue}throw error}}throw new Error('CONCURRENT_RETRY')}
export async function attemptSnapshot(userId:string,id:string,client:PrismaClient=db){
 let a=await client.attempt.findFirst({where:{id,userId},include:{actions:{orderBy:{sequenceNo:'asc'},select:{kind:true,payload:true}},challenge:{include:{options:{orderBy:{sortOrder:'asc'}}}}}});if(!a)throw new Error('NOT_FOUND');
 for(let retry=0;a.status==='ACTIVE'&&retry<3;retry++){
  const clock=await client.$queryRaw<{now:Date}[]>`SELECT clock_timestamp() AS now`;if(clock[0].now<a.expiresAt)break;
  try{await applyGameAction(userId,id,{requestId:randomUUID(),expectedRevision:a.revision,kind:'TIMEOUT',payload:{}},client)}catch(error){if(!['P2034','P2002','REVISION_CONFLICT'].includes((error as{code?:string;message?:string}).code??(error as Error).message))throw error}
  a=await client.attempt.findFirst({where:{id,userId},include:{actions:{orderBy:{sequenceNo:'asc'},select:{kind:true,payload:true}},challenge:{include:{options:{orderBy:{sortOrder:'asc'}}}}}});if(!a)throw new Error('NOT_FOUND');
 }
 const clock=await client.$queryRaw<{now:Date}[]>`SELECT clock_timestamp() AS now`;const c=a.challenge;const config=c.publicConfig as Config;const s=a.stateJson as unknown as State;const terminal=a.status!=='ACTIVE';const result=terminal?{reward:a.finalReward,payout:(a.finalReward??0)*(a.jokerUsed?2:1),jokerUsed:a.jokerUsed,reason:a.endReason,finishedAt:a.finishedAt?.toISOString()??null}:null;const review=terminal?answerReview(c.mode,c.options,config,c.explanation,a.actions,s.acceptedOptionIds):null;return {attemptId:a.id,challengeId:c.id,position:c.position,status:a.status,revision:a.revision,startedAt:a.startedAt.toISOString(),expiresAt:a.expiresAt.toISOString(),serverNow:clock[0].now.toISOString(),mode:c.mode,title:c.title,prompt:c.prompt,publicConfig:config,rewardLadder:publicRewardLadder(c.mode,c.rewardRules as unknown as RewardRules),options:(terminal?c.options:c.mode==='HIGH_LOW'?c.options.slice(s.step,s.step+1):c.options).map(safeOption).filter(o=>terminal||c.mode!=='ORDER'||!s.acceptedOptionIds.includes(o.id)),acceptedOptionIds:s.acceptedOptionIds,step:s.step,potentialReward:s.potentialReward,canCashOut:s.step>0,jokerUsed:a.jokerUsed,result,review};}
export async function applyGameAction(userId:string,id:string,input:{requestId:string;expectedRevision:number;kind:ActionKind;payload:Record<string,unknown>},client:PrismaClient=db){const requestHash=createHash('sha256').update(JSON.stringify([input.expectedRevision,input.kind,input.payload])).digest('hex');for(let retry=0;retry<4;retry++){try{return await client.$transaction(async tx=>{
 const a=await tx.attempt.findFirst({where:{id,userId},include:{challenge:{include:{options:{orderBy:{sortOrder:'asc'}}}}}});if(!a)throw new Error('NOT_FOUND');
 if(input.kind!=='TIMEOUT'){const account=await tx.user.findUnique({where:{id:userId},select:{status:true}});if(!account||account.status!=='ACTIVE')throw new Error('ACCOUNT_INACTIVE')}
 const replay=await tx.attemptAction.findUnique({where:{attemptId_requestId:{attemptId:id,requestId:input.requestId}}});if(replay){if(replay.requestHash!==requestHash)throw new Error('IDEMPOTENCY_CONFLICT');return replay.responseSnapshot;}
 if(a.status!=='ACTIVE')return {status:a.status,revision:a.revision,result:{reward:a.finalReward,payout:(a.finalReward??0)*(a.jokerUsed?2:1),jokerUsed:a.jokerUsed,reason:a.endReason}};
 const nowRows=await tx.$queryRaw<{now:Date}[]>`SELECT clock_timestamp() AS now`;const now=nowRows[0].now;
 const c=a.challenge, options=c.options.map(o=>({id:o.id,label:o.label,sortOrder:o.sortOrder,numericValue:o.numericValue??undefined,correctFlag:o.correctFlag??undefined,orderRank:o.orderRank??undefined}));const rules=c.rewardRules as unknown as RewardRules, config=c.publicConfig as Config;const state=a.stateJson as unknown as State;
 let next={...state,acceptedOptionIds:[...state.acceptedOptionIds]},terminal=false,reward=0,reason:EndReason|undefined,status:AttemptStatus='COMPLETED';
 if(now>=a.expiresAt){terminal=true;reason='TIMEOUT';status='EXPIRED';reward=c.mode==='ORDER'||c.mode==='HIGH_LOW'?state.potentialReward:0;}
 else if(input.kind==='ABANDON'){terminal=true;reason='ABANDONED';status='ABANDONED';}
 else if(input.kind==='CASH_OUT'&&(c.mode==='ORDER'||c.mode==='HIGH_LOW')&&state.step>0){terminal=true;reason='CASHED_OUT';reward=state.potentialReward;}
 else if(a.revision!==input.expectedRevision)throw new Error('REVISION_CONFLICT');
 else if(input.kind==='SUBMIT_SELECTION'&&(c.mode==='EDGE'||c.mode==='CONFIDENCE')){const ids=input.payload.optionIds;if(!Array.isArray(ids)||ids.some(x=>typeof x!=='string'))throw new Error('INVALID_INPUT');if(c.mode==='EDGE'&&ids.length!==config.pickCount)throw new Error('INVALID_INPUT');if(c.mode==='CONFIDENCE'&&ids.length<(config.minSelect??1))throw new Error('INVALID_INPUT');reward=c.mode==='EDGE'?scoreEdge(options,ids as string[],{pickCount:config.pickCount!,target:config.target!,direction:(config.direction==='UNDER_ONLY'?'UNDER_ONLY':'ABSOLUTE')},rules as never):scoreConfidence(options,ids as string[],config.minSelect??1,rules as never);terminal=true;reason='SUBMITTED';}
 else if(input.kind==='PICK_NEXT'&&c.mode==='ORDER'){const oid=input.payload.optionId;if(typeof oid!=='string')throw new Error('INVALID_INPUT');const correct=orderStep(options,state.acceptedOptionIds,oid,config.direction==='DESC'?'DESC':'ASC');if(!correct){terminal=true;status='FAILED';reason='WRONG';}else{next.acceptedOptionIds.push(oid);next.step++;next.potentialReward=countReward(next.step,rules as never);if(next.acceptedOptionIds.length===options.length){terminal=true;reason='MAX_STEPS';reward=countReward(next.step,rules as never);} }}
 else if(input.kind==='COMPARE'&&c.mode==='HIGH_LOW'){const choice=input.payload.choice;if(choice!=='GREATER'&&choice!=='LESS')throw new Error('INVALID_INPUT');const step=Number(input.payload.step);if(step!==state.step)throw new Error('REVISION_CONFLICT');const option=options[state.step];if(!option?.numericValue||!config.referenceValue)throw new Error('CONTENT_INVALID');if(!highLowStep(option.numericValue,BigInt(config.referenceValue),choice)){terminal=true;status='FAILED';reason='WRONG';}else{next.step++;next.potentialReward=countReward(next.step,rules as never);if(next.step>=options.length){terminal=true;reason='MAX_STEPS';reward=countReward(next.step,rules as never);}}}
 else throw new Error('INVALID_ACTION');
 if(terminal){if(!reason)reason='SUBMITTED';const finalReward=reward,payout=finalReward*(a.jokerUsed?2:1);const updated=await tx.attempt.update({where:{id},data:{status,finishedAt:now,endReason:reason,finalReward,revision:{increment:1},stateJson:next}});if(finalReward>0){for(let issueNo=1;issueNo<=(a.jokerUsed?2:1);issueNo++)await tx.banknote.create({data:{attemptId:id,issueNo,userId,seasonId:a.seasonId,denomination:finalReward,earnedAt:now}});}await tx.seasonTotal.upsert({where:{userId_seasonId:{userId,seasonId:a.seasonId}},create:{userId,seasonId:a.seasonId,totalAmount:payout,completedCount:1},update:{totalAmount:{increment:payout},completedCount:{increment:1}}});const response={status:updated.status,revision:updated.revision,result:{reward:finalReward,payout,jokerUsed:a.jokerUsed,reason,finishedAt:now.toISOString()}};await tx.attemptAction.create({data:{attemptId:id,sequenceNo:a.revision+1,requestId:input.requestId,kind:input.kind,payload:input.payload as Prisma.InputJsonValue,requestHash,responseSnapshot:response as Prisma.InputJsonValue}});return response;}
 const updated=await tx.attempt.update({where:{id},data:{stateJson:next,correctCount:next.step,revision:{increment:1}}});const response={status:updated.status,revision:updated.revision,step:next.step,potentialReward:next.potentialReward,acceptedOptionIds:next.acceptedOptionIds};await tx.attemptAction.create({data:{attemptId:id,sequenceNo:a.revision+1,requestId:input.requestId,kind:input.kind,payload:input.payload as Prisma.InputJsonValue,requestHash,responseSnapshot:response as Prisma.InputJsonValue}});return response;
},{isolationLevel:'Serializable'});}catch(error){const code=(error as{code?:string}).code;if((code==='P2034'||code==='P2002')&&retry<3){await new Promise(r=>setTimeout(r,10*(retry+1)));continue}throw error}}throw new Error('CONCURRENT_RETRY')}
