import {test} from 'node:test';
import assert from 'node:assert/strict';
import {fetchVerifiedVideos} from '../lib/bili-verified.mjs';

const row={id:'endfield-bili-av117554076975227',url:'https://www.bilibili.com/video/av117554076975227/',
  title:'角色物料',date:'2026-11-04',time:'11:30',channel:'B站官方视频',mediaType:'video'};
const video={aid:117554076975227,bvid:'BV1Dwx26mEb9',title:row.title,pubdate:1793763000,owner:{mid:1265652806},stat:{view:1234567}};
const response= v=>new Response(`<script>window.__INITIAL_STATE__=${JSON.stringify({videoData:v})};(function(){ throw new Error('must not run'); }());</script>`);

test('public detail refresh: keep AV merge key, identify canonical BV and read exact integer views',async()=>{
  const batch=await fetchVerifiedVideos([row],{fetchImpl:async()=>response(video)});
  assert.equal(batch.status,'partial'); assert.match(batch.detail,/不代表账号全量/);
  assert.deepEqual(batch.posts,[{...row,canonicalUrl:'https://www.bilibili.com/video/BV1Dwx26mEb9/',metrics:{views:1234567}}]);
});

test('reject identity changes, other timestamps or missing metric instead of assigning 0',async()=>{
  for(const diff of [{owner:{mid:9}},{aid:9},{title:'其他物料'},{pubdate:1793766600},{stat:{view:'123万'}}]){
    const result=await fetchVerifiedVideos([row],{fetchImpl:async()=>response({...video,...diff})});
    assert.equal(result.status,'unavailable'); assert.equal(result.posts.length,0);
  }
});

test('only allow direct HTTPS video pages; halt, do not retry an access challenge',async()=>{
  let calls=0;
  const batch=await fetchVerifiedVideos([{...row,url:'https://www.bilibili.com.evil/video/BV1Dwx26mEb9/'},row,row],{
    fetchImpl:async(url,options)=>{calls++; assert.equal(url,row.url); assert.equal(options.redirect,'error'); return new Response('',{status:412});}});
  assert.equal(calls,1); assert.equal(batch.status,'unavailable'); assert.match(batch.detail,/412/);
});
