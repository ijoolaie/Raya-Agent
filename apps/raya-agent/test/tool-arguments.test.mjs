import test from 'node:test';
import assert from 'node:assert/strict';
import { validateToolArguments, assertValidToolArguments } from '../src/tool-arguments.mjs';

const schema={type:'object',required:['path'],additionalProperties:false,properties:{
  path:{type:'string',minLength:1,maxLength:100},
  recursive:{type:'boolean'},
  limit:{type:'integer',minimum:1,maximum:20},
  filters:{type:'array',maxItems:3,items:{type:'string',maxLength:10}}
}};
test('accepts valid arguments and omitted optional properties',()=>{
  assert.equal(validateToolArguments(schema,{path:'docs/a.md',limit:5}).valid,true);
});
test('rejects missing required, wrong types, unknown properties and bounds',()=>{
  assert.equal(validateToolArguments(schema,{}).valid,false);
  assert.equal(validateToolArguments(schema,{path:4}).valid,false);
  assert.equal(validateToolArguments(schema,{path:'x',extra:true}).valid,false);
  assert.equal(validateToolArguments(schema,{path:'x',limit:0}).valid,false);
  assert.equal(validateToolArguments(schema,{path:'x',filters:['a','b','c','d']}).valid,false);
});
test('rejects malformed schemas and unsupported keywords closed',()=>{
  assert.equal(validateToolArguments({type:'object',properties:{x:{type:'string',format:'date'}}},{x:'today'}).valid,false);
  assert.equal(validateToolArguments({type:'object',required:'x'},{x:1}).valid,false);
});
test('assert helper provides a useful error',()=>{
  assert.throws(()=>assertValidToolArguments(schema,{}),/Invalid tool arguments at \$\.path/);
});
test('safe literal patterns are constrained and checked',()=>{
  assert.equal(validateToolArguments({type:'object',properties:{id:{type:'string',pattern:'^abc$'}}},{id:'abc'}).valid,true);
  assert.equal(validateToolArguments({type:'object',properties:{id:{type:'string',pattern:'(a+)+$'}}},{id:'aaaa'}).valid,false);
});
