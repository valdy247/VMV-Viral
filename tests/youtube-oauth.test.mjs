import test from "node:test";
import assert from "node:assert/strict";
import {seal,unseal,oauthStart,validateState,authorized,SCOPES,REDIRECT,UPLOAD_SCOPE} from "../lib/youtube-oauth.mjs";
process.env.YOUTUBE_CLIENT_ID="fixture-client";
process.env.YOUTUBE_CLIENT_SECRET="fixture-secret";
process.env.VMV_VIRAL_SECRET="fixture-private-service-secret";
process.env.VMV_RENDER_URL="https://example.test";
process.env.VMV_ACCESS_TOKEN="fixture-owner";
test("OAuth state uses exact callback, offline consent, PKCE, and only read scopes",()=>{const a=oauthStart(),u=new URL(a.url);assert.equal(u.origin,"https://accounts.google.com");assert.equal(u.searchParams.get("redirect_uri"),REDIRECT);assert.equal(u.searchParams.get("access_type"),"offline");assert.equal(u.searchParams.get("code_challenge_method"),"S256");assert.deepEqual(u.searchParams.get("scope").split(" "),SCOPES);assert.ok(validateState(a.cookie,u.searchParams.get("state")));assert.equal(validateState(a.cookie,"x".repeat(43)),null);});
test("authenticated encryption rejects tampering, expiry and cross-purpose access",()=>{const x=seal({refreshToken:"fixture-sensitive"},"youtube-grant");assert.equal(x.includes("fixture-sensitive"),false);assert.equal(unseal(x,"youtube-grant").refreshToken,"fixture-sensitive");assert.equal(unseal(x,"oauth-state"),null);const p=x.split(".");p[3]=(p[3][0]==="A"?"B":"A")+p[3].slice(1);assert.equal(unseal(p.join("."),"youtube-grant"),null);assert.equal(validateState(seal({state:"a".repeat(43),verifier:"b",expires:Date.now()-1},"oauth-state"),"a".repeat(43)),null);});
test("private token is required before initiating or reading the connection",()=>{assert.equal(authorized(new Request("https://example.test")),false);assert.equal(authorized(new Request("https://example.test",{headers:{authorization:"Bearer fixture-owner"}})),true);});

test("upload grant is an explicit upgrade, not a default read permission",()=>{const a=oauthStart(true),u=new URL(a.url);assert.deepEqual(u.searchParams.get("scope").split(" "),[...SCOPES,UPLOAD_SCOPE]);assert.equal(validateState(a.cookie,u.searchParams.get("state")).enableUpload,true);assert.equal(new URL(oauthStart().url).searchParams.get("scope").includes(UPLOAD_SCOPE),false);});
