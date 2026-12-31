// All coordinates are local to this office. Pets have no Bot identity.
export const petNodes=['pet','feed','play'];
export const catsViews=['cats','orange','tabby','cow'];
export const corner={
 pet:{x:17.565,z:8.023,wait:8.8},
 feed:{x:17.519,z:9.798,wait:12.1},
 play:{x:17.543,z:11.592,wait:8.5}
};
export function assignPetLane(add){
 add('strokeTurn',16.132,corner.pet.z,'gate');
 add('visit',16.161,6.194,'strokeTurn',2.728);
 add('pet',corner.pet.x,corner.pet.z,'strokeTurn',Math.PI/2,'pet');
 add('bowlTurn',16.117,corner.feed.z,'gate');
 add('feed',corner.feed.x,corner.feed.z,'bowlTurn',Math.PI/2,'feed');
 add('toyTurn',16.128,corner.play.z,'bowlTurn');
 add('play',corner.play.x,corner.play.z,'toyTurn',Math.PI/2,'play');
}
export function canCare(floor,key){
 if(!petNodes.includes(key))return true;
 if(floor.petUntil>floor.clock||key==='feed'&&floor.fedUntil>floor.clock)return false;
 return !floor.cast.some(a=>petNodes.includes(a.target)||petNodes.includes(a.node));
}
export function release(floor,a,prior,target){
 if(petNodes.includes(prior)&&prior!==target)floor.petUntil=floor.clock+floor.time(4.2,9.4);
 if(target==='feed')floor.fedUntil=floor.clock+floor.time(106,157);
}
