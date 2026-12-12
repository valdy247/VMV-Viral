import {test} from "node:test";
import assert from "node:assert/strict";
import {resolveCheckoutCustomer} from "../lib/paddle-sandbox-customer.mjs";
const email="owner@example.test",id="ctm_"+"a".repeat(26),customer={id,email,status:"active"};
test("verified email resolves exact existing active customer",async()=>{const calls=[];const result=await resolveCheckoutCustomer(async(path,opts)=>{calls.push(path);assert.equal(opts,undefined);return [customer];},"OWNER@example.test");assert.equal(result,id);assert.deepEqual(calls,["customers?email=owner%40example.test&status=active"]);});
test("customer creation uses only verified email",async()=>{let created=0;const result=await resolveCheckoutCustomer(async(path,opts)=>{if(!opts)return [];created++;assert.deepEqual(opts,{method:"POST",body:{email}});return customer;},email);assert.equal(result,id);assert.equal(created,1);});
test("concurrent customer creation recovers from unique email conflict",async()=>{let reads=0;assert.equal(await resolveCheckoutCustomer(async(path,opts)=>{if(opts)throw Error("conflict");return ++reads===1?[]:[customer];},email),id);});
test("customer mismatch or ambiguity fails closed",async()=>{for(const rows of [[{...customer,email:"other@example.test"}],[customer,customer],[{...customer,status:"archived"}]])await assert.rejects(resolveCheckoutCustomer(async()=>rows,email));});
