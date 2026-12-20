import {test} from "node:test";
import assert from "node:assert/strict";
import {validateDecision,autonomousPayload,repairEligible,beginRepair,finishRepair,AUTO_EDIT_FILE} from "../lib/studio-autonomy.mjs";
const shot={reason:"Luna no habla",imagePrompt:"",videoPrompt:"Luna speaks the approved line",referenceIndex:0};
const d={p:{autoEdit:true,images:["a","b"],resolution:"768p"},autonomy:{status:"idle",attempts:[]},files:[{name:"Video_edicion_automatica.mp4"}],edit:{review:{passed:false,issues:[{description:"wrong speaker"}]},plan:{speakingCoverage:.7}}};
test("bounded exclusive repair budget",()=>{
 assert.throws(()=>validateDecision({mode:"support",reason:"missing",shots:[shot,shot,shot]},2));
 assert.throws(()=>validateDecision({mode:"regenerate",reason:"missing",shots:[shot,shot]},2));
 assert.throws(()=>validateDecision({mode:"support",reason:"missing",shots:[{...shot,referenceIndex:2}]},2));
 assert.equal(autonomousPayload(d.p,{mode:"support",reason:"missing",shots:[shot]},0,["ref"]).duration,5);
 assert.equal(autonomousPayload(d.p,{mode:"regenerate",reason:"missing",shots:[shot]},0,["a","b"]).duration,15);
});
test("only actual defects qualify; one round, original kept if still bad",()=>{
 assert.equal(repairEligible(d),true);
 assert.equal(repairEligible({...d,edit:{review:{passed:false,issues:[]}}}),false);
 const started=beginRepair(d);assert.equal(repairEligible(started),false);
 const repaired={...started,files:[...d.files,{name:AUTO_EDIT_FILE}],edit:{review:{passed:false,issues:[]}}};
 assert.equal(finishRepair(repaired,"needs-review").edit.selectedFile,null);
 assert.equal(finishRepair(repaired,"needs-review").phase,"edit-failure-report");
 assert.equal(finishRepair({...repaired,autonomy:{...repaired.autonomy,previous:{review:{passed:true}}}},"needs-review").edit.selectedFile,"Video_edicion_automatica.mp4");
 assert.equal(finishRepair(repaired,"completed").edit.selectedFile,AUTO_EDIT_FILE);
 assert.equal(repairEligible(finishRepair(repaired,"completed")),false);
});
