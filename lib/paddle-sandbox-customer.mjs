import {emailOf,validEmail} from "./commercial-auth.mjs";
export const paddleCustomerId=v=>typeof v==="string"&&/^ctm_[a-z0-9]{26}$/.test(v);
export async function resolveCheckoutCustomer(api,verifiedEmail){
 const email=emailOf(verifiedEmail);
 if(!validEmail(email))throw Error("invalid_verified_email");
 const lookup=async()=>{
  const rows=await api("customers?email="+encodeURIComponent(email)+"&status=active");
  if(!Array.isArray(rows)||rows.length>1)throw Error("customer_lookup_invalid");
  if(rows.length===0)return null;
  const row=rows[0];if(!paddleCustomerId(row.id)||emailOf(row.email)!==email||row.status!=="active")throw Error("customer_mismatch");
  return row.id;
 };
 const existing=await lookup();if(existing)return existing;
 let row;try{row=await api("customers",{method:"POST",body:{email}});}catch{
  // A concurrent request may have created the same unique email.
  const raced=await lookup();if(raced)return raced;throw Error("customer_creation_failed");
 }
 if(!paddleCustomerId(row?.id)||emailOf(row.email)!==email||row.status!=="active")throw Error("customer_creation_invalid");
 return row.id;
}
