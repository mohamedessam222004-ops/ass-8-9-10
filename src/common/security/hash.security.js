import bcrypt from "bcrypt";
import { SALT } from "../../modules/config.js";
export const hash =async(plaintext,saltround=SALT ,minor='b')=>{
    const saltsignature=await bcrypt.genSalt(saltround ,minor)
    const cipherText =await bcrypt.hash(plaintext,saltsignature)
    return cipherText
}
export const compare=async(plaintext ,cipherText)=>{
     const match =await bcrypt.compare(plaintext,cipherText)
    return match
}

