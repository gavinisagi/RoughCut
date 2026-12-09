import {describe,expect,it} from "vitest";
import {setSpeed,speedParts,toOutput,toSource,validateSpeeds} from "../src/speed.js";
describe("local speed",()=>{
  it.each([[2,8],[.5,14]])("maps a four second selection at %sx", (rate,total)=>{
    const parts=speedParts([[0,10]],setSpeed([],3,7,rate));
    expect(toOutput(parts)).toBe(total);
    for(const source of [0,2,3,4,7,9,10])expect(toSource(parts,toOutput(parts,source))).toBeCloseTo(source);
    expect(toOutput(speedParts([[0,10]]))).toBe(10);
  });
  it("replaces part of a range, supports reset and skips removed material",()=>{
    const first=setSpeed([],1,8,2),next=setSpeed(first,3,6,.5);
    expect(first).toEqual([{start:1,end:8,rate:2}]);
    expect(toOutput(speedParts([[0,4],[6,10]],next))).toBe(7);
    expect(setSpeed(next,0,10,1)).toEqual([]);
    expect(()=>validateSpeeds([{start:1,end:0,rate:1}])).toThrow();
  });
});
