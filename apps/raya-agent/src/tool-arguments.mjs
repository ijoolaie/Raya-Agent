const TYPES=new Set(['object','array','string','number','integer','boolean','null']);
const META=new Set(['$schema','description','default']);
const SAFE_PATTERNS=new Set(['^[A-Z]{1,3}[1-9][0-9]{0,5}$','^[A-Z]{1,3}[1-9][0-9]*(:[A-Z]{1,3}[1-9][0-9]*)?$']);
const KEYS=new Set(['type','properties','required','additionalProperties','items','enum','const','minLength','maxLength','minItems','maxItems','minimum','maximum','exclusiveMinimum','exclusiveMaximum','pattern','format','anyOf','propertyNames']);
const bad=(path,message)=>({valid:false,path,message});
function schemaCheck(s,p='$'){
 if(!s||typeof s!=='object'||Array.isArray(s))return bad(p,'schema must be an object');
 for(const k of Object.keys(s))if(!META.has(k)&&!KEYS.has(k))return bad(p,'unsupported schema keyword: '+k);
 if(s.type!==undefined&&(!TYPES.has(s.type)))return bad(p,'unsupported schema type');
 if(!s.type&&!s.anyOf)return bad(p,'schema must declare type or anyOf');
 for(const [k,v] of Object.entries(s.properties||{})){const r=schemaCheck(v,p+'.properties.'+k);if(!r.valid)return r;}
 if(s.required!==undefined&&(!Array.isArray(s.required)||s.required.some(x=>typeof x!=='string')))return bad(p+'.required','required must be a string array');
 if(s.additionalProperties&&typeof s.additionalProperties==='object'){const r=schemaCheck(s.additionalProperties,p+'.additionalProperties');if(!r.valid)return r;}else if(s.additionalProperties!==undefined&&typeof s.additionalProperties!=='boolean')return bad(p+'.additionalProperties','invalid additionalProperties');
 if(s.items){const r=schemaCheck(s.items,p+'.items');if(!r.valid)return r;}
 if(s.propertyNames){const r=schemaCheck(s.propertyNames,p+'.propertyNames');if(!r.valid)return r;if(s.propertyNames.type!=='string')return bad(p+'.propertyNames','must be string schema');}
 if(s.anyOf){if(!Array.isArray(s.anyOf)||!s.anyOf.length||s.anyOf.length>16)return bad(p+'.anyOf','invalid anyOf');for(let i=0;i<s.anyOf.length;i++){const r=schemaCheck(s.anyOf[i],p+'.anyOf['+i+']');if(!r.valid)return r;}}
 if(s.format!==undefined&&!['uuid','uri'].includes(s.format))return bad(p+'.format','unsupported format');
 if(s.pattern!==undefined&&s.format!=='uuid'&&!SAFE_PATTERNS.has(s.pattern)&&(!/^\^?[A-Za-z0-9 _.,:@/+ -]*\$?$/.test(s.pattern)))return bad(p+'.pattern','pattern is outside supported subset');
 for(const k of ['minLength','maxLength','minItems','maxItems'])if(s[k]!==undefined&&(!Number.isInteger(s[k])||s[k]<0))return bad(p+'.'+k,'invalid bound');
 for(const k of ['minimum','maximum','exclusiveMinimum','exclusiveMaximum'])if(s[k]!==undefined&&(typeof s[k]!=='number'||!Number.isFinite(s[k])))return bad(p+'.'+k,'invalid numeric bound');
 if(s.enum!==undefined&&(!Array.isArray(s.enum)||s.enum.length>256))return bad(p+'.enum','invalid enum');
 return {valid:true};
}
function isType(v,t){if(t==='null')return v===null;if(t==='array')return Array.isArray(v);if(t==='object')return !!v&&typeof v==='object'&&!Array.isArray(v);if(t==='integer')return Number.isSafeInteger(v);if(t==='number')return typeof v==='number'&&Number.isFinite(v);return typeof v===t;}
function valueCheck(s,v,p){
 if(s.anyOf&&!s.anyOf.some(x=>valueCheck(x,v,p).valid))return bad(p,'value does not match anyOf');
 if(s.type&&!isType(v,s.type))return bad(p,'expected '+s.type);
 if(s.enum&&!s.enum.some(x=>JSON.stringify(x)===JSON.stringify(v)))return bad(p,'value is not in enum');
 if(Object.hasOwn(s,'const')&&JSON.stringify(s.const)!==JSON.stringify(v))return bad(p,'value does not match const');
 if(s.type==='object'){for(const k of s.required||[])if(!Object.hasOwn(v,k))return bad(p+'.'+k,'required property is missing');for(const k of Object.keys(v)){if(s.propertyNames){const r=valueCheck(s.propertyNames,k,p+'.<key>');if(!r.valid)return r;}if(Object.hasOwn(s.properties||{},k)){const r=valueCheck(s.properties[k],v[k],p+'.'+k);if(!r.valid)return r;}else if(s.additionalProperties===false)return bad(p+'.'+k,'additional property is not allowed');else if(s.additionalProperties&&typeof s.additionalProperties==='object'){const r=valueCheck(s.additionalProperties,v[k],p+'.'+k);if(!r.valid)return r;}}}
 if(s.type==='array'){if(s.minItems!==undefined&&v.length<s.minItems)return bad(p,'array too short');if(s.maxItems!==undefined&&v.length>s.maxItems)return bad(p,'array too long');if(s.items)for(let i=0;i<v.length;i++){const r=valueCheck(s.items,v[i],p+'['+i+']');if(!r.valid)return r;}}
 if(s.type==='string'){if(s.minLength!==undefined&&v.length<s.minLength)return bad(p,'string too short');if(s.maxLength!==undefined&&v.length>s.maxLength)return bad(p,'string too long');if(s.format==='uuid'&&!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v))return bad(p,'invalid UUID');if(s.format==='uri'){try{new URL(v);}catch{return bad(p,'invalid URI');}}if(s.pattern&&SAFE_PATTERNS.has(s.pattern)&&!new RegExp(s.pattern).test(v))return bad(p,'pattern mismatch');if(s.pattern&&!SAFE_PATTERNS.has(s.pattern)&&s.format!=='uuid'){const exact=s.pattern.startsWith('^')&&s.pattern.endsWith('$'),pre=s.pattern.startsWith('^'),post=s.pattern.endsWith('$'),q=s.pattern.replace(/^\^/,'').replace(/\$$/,'');if(exact?v!==q:pre?!v.startsWith(q):post?!v.endsWith(q):!v.includes(q))return bad(p,'pattern mismatch');}}
 if(s.type==='number'||s.type==='integer'){if(s.minimum!==undefined&&v<s.minimum)return bad(p,'below minimum');if(s.maximum!==undefined&&v>s.maximum)return bad(p,'above maximum');if(s.exclusiveMinimum!==undefined&&v<=s.exclusiveMinimum)return bad(p,'below exclusive minimum');if(s.exclusiveMaximum!==undefined&&v>=s.exclusiveMaximum)return bad(p,'above exclusive maximum');}
 return {valid:true};
}
export function validateToolSchema(s){return schemaCheck(s);}
export function validateToolArguments(s,a){const r=schemaCheck(s);if(!r.valid)return r;if(!a||typeof a!=='object'||Array.isArray(a))return bad('$','arguments must be an object');return valueCheck(s,a,'$');}
export function assertValidToolArguments(s,a){const r=validateToolArguments(s,a);if(!r.valid)throw new TypeError('Invalid tool arguments at '+r.path+': '+r.message);return true;}
