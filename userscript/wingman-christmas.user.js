// ==UserScript==
// @name         Wingman Christmas Town
// @namespace    ocrp.torn
// @version      1.2.0
// @description  Christmas Town helper for Torn PDA: step-by-step snow globe guides that follow you, chest codes, mini map that remembers chests, gifts and chests nearby with directions, mini-game helpers, daily tracker and what your finds are worth.
// @match        https://www.torn.com/christmas_town.php*
// @grant        none
// @run-at       document-start
// @license      MIT
// ==/UserScript==

/*
 * Reads what Torn already sends to the Christmas Town page while you play, and api.torn.com for item prices when you open Finds.
 * It never moves, clicks, types, opens or guesses for you, and it sends no requests to torn.com itself.
 *
 * Snow globe steps: "Christmas Town Enhanced - Snowglobe Finder" by Pint-Shot-Riot (MIT), from guides by the players named in AUTHORS.
 * Word list, picture list and map styles: "Christmas Town Helper +" by Hardy, zstorm and St_Evil (MIT).
 * Garland solver and part of the word list: "Torn Christmas Town Helper" by MrSamooka (MIT).
 *
 * MIT License. Copyright (c) the authors above and the Wingman authors.
 * Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files
 * (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge,
 * publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so,
 * subject to the following conditions: The above copyright notice and this permission notice shall be included in all copies or
 * substantial portions of the Software.
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF
 * MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE
 * FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION
 * WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
 */

(function () {
  'use strict';

  const PDA_KEY = '###PDA-APIKEY###'; // Torn PDA swaps this for your key. Keep it the only copy of that text in the file.

  const WORDS = (
    'advent,angel,bauble,baubles,bells,blizzard,bonus,candle,candy,candy cane,card,carol,carols,charity,chestnuts,chill,chimney,christmas,christmas tree,' +
    'cider,coal,cocoa,cookie,creche,december,decoration,eggnog,elf,elves,eve,family,father christmas,feast,festive,fir,fireplace,firewood,frankincense,' +
    'frost,frosty,fruitcake,garland,gift,gifts,gingerbread,give,glove,gloves,gold,goodwill,goose,greetings,grinch,ham,happy,holiday,holly,holly and ivy,' +
    'hope,ice skates,icicle,icing,icy,ivy,jack frost,jesus,jingle,jolly,joy,joyful,kings,krampus,lantern,lights,list,love,manger,merry,mince pie,mistletoe,' +
    'mittens,myrrh,nativity,naughty,nice,nick,noel,north,north pole,nutcracker,ornaments,package,pageant,parade,partridge,party,pie,pinecone,presents,' +
    'pudding,reindeer,rejoice,ribbon,rudolph,saint nick,santa,santa claus,scarf,scrooge,season,shopping,silent night,skate,sled,sleigh,sleighbells,snow,' +
    'snow angel,snowball,snowflake,snowman,snowmen,snowy,socks,spirit,star,stocking,stockings,sugar,sugarplum,sweater,tidings,tinsel,toboggan,toy,tradition,' +
    'tree,trimming,turkey,unwrap,vacation,visit,wassail,winter,wise men,wish,wonder,workshop,wrap,wrapping,wreath,xmas,yeti,yule,yule log,yuletide'
  ).toUpperCase().split(',');

  // Santa Claws: how the wrong pictures start.
  const CLAWS = (
    'DAFBMVEUAAADuy DAFBMVEUAAADu4 DAFBMVEUAAADms DAFBMVEUAAADjr DAFBMVEUAAADj4 DAFBMVEUAAADSx DAFBMVEUAAADPy DAFBMVEUAAADOx DAFBMVEUAAADLx DAFBMVEUAAADKq ' +
    'DAFBMVEUAAADCS DAFBMVEUAAAD03 DAFBMVEUAAACun DAFBMVEUAAACnk DAFBMVEUAAACmg DAFBMVEUAAACSe DAFBMVEUAAACGL DAFBMVEUAAAC1U DAFBMVEUAAAC0w DAFBMVEUAAAByX ' +
    'DAFBMVEUAAABsX DAFBMVEUAAAB7g CzVBMVEUAAACTM C9FBMVEUAAADlw C9FBMVEUAAAD67 C9FBMVEUAAACnR C91BMVEUAAADy2 C91BMVEUAAADrw C91BMVEUAAADlt C91BMVEUAAADl5 ' +
    'C91BMVEUAAADgp C91BMVEUAAADgo C91BMVEUAAADak C91BMVEUAAADKx C91BMVEUAAADJn C91BMVEUAAAD9+ C91BMVEUAAAD57 C91BMVEUAAAD16 C91BMVEUAAAClR C91BMVEUAAACdN ' +
    'C91BMVEUAAAC0R C91BMVEUAAABxW C8VBMVEUAAADKe C8VBMVEUAAADKc C7lBMVEUAAACXN C/VBMVEUAAADy1 C/VBMVEUAAADw7 C/VBMVEUAAADvz C/VBMVEUAAADu6 C/VBMVEUAAADsx ' +
    'C/VBMVEUAAADrx C/VBMVEUAAADr1 C/VBMVEUAAADpv C/VBMVEUAAADnt C/VBMVEUAAADe6 C/VBMVEUAAADc2 C/VBMVEUAAADVg C/VBMVEUAAADOv C/VBMVEUAAADLh C/VBMVEUAAADFV ' +
    'C/VBMVEUAAADEx C/VBMVEUAAAD68 C/VBMVEUAAAD28 C/VBMVEUAAACup C/VBMVEUAAACQN C/VBMVEUAAAC0p C/VBMVEUAAAC0l C/VBMVEUAAABsX C/VBMVEUAAABpe C/VBMVEUAAAB2V ' +
    'C/VBMVEUAAAB/e C+lBMVEUAAADy1 C+lBMVEUAAADt5 C+lBMVEUAAADj4 C+lBMVEUAAADf0 C+lBMVEUAAADcr C+lBMVEUAAADal C+lBMVEUAAADLv C+lBMVEUAAADJx C+lBMVEUAAAD9+ ' +
    'C+lBMVEUAAACnl C+lBMVEUAAACWM C+lBMVEUAAACMh C+lBMVEUAAAC+Y'
  ).split(' ').map(c => `[class^='cell'] img[src^='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAGQAAABkCAMAAABHPGVmAAA${c}']`).join(',');

  // o globe, m map, alt other names, h summary, join map id, g guides (id = Torn forum thread), s steps [x, y, text, pictures, turns],
  // turns = corners to pass on the way, [x, y, how close counts], or moves from where you start ('u3 l2'),
  // marks [x, y, who, what, kind], items [name, places], hold = steps you finish yourself, strict = steps too close together to skip ahead
  const GLOBES = [
    { o: "Candy Cane", m: "Christmas Town", alt: [], h: "Official map. 2026: the penguin has been kidnapped - goblins, a fortune teller and a prison break.", g: [{"t":"2026 snow globe guide","id":16631792},{"t":"Candy Cane 2026 (stitched maps)","id":16632565},{"t":"Goblin quest coords","id":16631802},{"t":"Penguin quest 2026","id":16631776},{"t":"Penguin in Peril coords","id":16631882},{"t":"Simple snowglobe guide","id":16632362},{"t":"Snow globe how to 2025","id":16526466},{"t":"Xmas Town Tree Globe","id":16439219},{"t":"2025 Labyrinth route","id":16526275}], join: "5be8379b241ebe455993a48e", note: "Route from Bunnyphobia's 2026 guide, with coords and pictures from a player's own run filling the gaps", tips: ["The mine carts get tags on the map too, so you can see which one has what","Mine carts say \"You're already holding gold\" if you try to take a second one - hand the first one in before grabbing another","The old way in still works: the Labyrinth (55,8) to the pool at 398,398 drops you by an elf at 103,-219 near the penguins","Talking to the wrong carnival NPC throws you out of the map - you then have to reset your spawn","Fell through the ice? Leave the hospital tents, take the road north then east to the bridge, and get back on the river through the hole in the fence just before it","Goblins and A Minor sometimes need talking to more than once before they take the item or hand over the necklace","Picked up the wrong thing? Bin it in a red bin - carts only work from the top and you can only carry one item"], hold: [11], marks: [[106,-129,"Do","tin"],[119,-125,"Re","coal"],[127,-124,"Mi","crystal"],[100,-142,"Fa","gold"],[106,-141,"Sol","silver"],[139,-141,"La","platinum"],[131,-132,"Ti","iron"],[113,-164,"","gold","cart"],[106,-158,"","gold","cart"],[119,-165,"","coal","cart"],[117,-158,"","coal","cart"],[125,-165,"","silver","cart"],[111,-158,"","silver","cart"],[130,-165,"","platinum","cart"],[102,-160,"","platinum","cart"],[102,-166,"","crystal","cart"],[107,-168,"","iron","cart"],[113,-172,"","tin","cart"],[99,-163,"","fast travel","cart"],[113,-141,"","fast travel","cart"],[133,-141,"","fast travel","cart"],[113,-172,"","tin cart (Do)","cart"],[119,-165,"","coal cart (Re)","cart"],[117,-158,"","coal cart (Re)","cart"],[102,-166,"","crystal cart (Mi)","cart"],[113,-164,"","gold cart (Fa)","cart"],[106,-158,"","gold cart (Fa)","cart"],[111,-158,"","silver cart (Sol)","cart"],[102,-160,"","platinum cart (La)","cart"],[107,-168,"","iron cart (Ti)","cart"],[132,-164,"","tunnel to Goblin Cavern","cart"],[157,27,"","fortune teller","cart"],[176,123,"","crashed car","cart"],[184,158,"","gate - green button","cart"],[200,157,"","the tower that opens","cart"]], items: [["Do tin",[]],["Re coal",[]],["Mi crystal",[]],["Fa gold",[]],["Sol silver",[]],["La platinum",[]],["Ti iron",[]],["Necklace",[]],["Silver",[]],["Keycard",[]]], s: [
      [78,59,"Go in the crystal cave",["https://editor.torn.com/fd36c35b-e815-42cb-ac40-bf96acc83e86-3608977.png"]],
      [null,null,"Head to the very far south east"],
      [115,-203,"The room of many penguins (Penguin Perch) - ignore them for now, go through the room heading north east",["https://editor.torn.com/e263960f-a09f-4f57-a520-73ba0b0ad463-3608977.png"]],
      [126,-197,"Zombie halls - head north",["https://editor.torn.com/c87c7f03-7ba0-45c8-8102-dca739c707d0-3608977.png"]],
      [129,-183,"Keep north through the dungeon rooms"],
      [125,-161,"Smeltery (the mine with the carts) - go north east, then loop round west",["https://editor.torn.com/ee977bdf-7d89-454b-8b41-0efd888f7522-3608977.png"]],
      [132,-164,"Go in the cave at the end of the path",["https://editor.torn.com/a9030be6-c6fa-438e-a518-ebb564f5e756-3608977.png"]],
      [118,-134,"Goblin Cavern - talk to the big goblin in the middle (A Minor). Bring every goblin what they want and he gives you the penguin",["https://editor.torn.com/d6362644-2fb8-4ced-9e11-2caa0846be40-3608977.png"]],
      [113,-142,"Touch the minecart to the south to unlock fast travel - it shoots you between the cavern and the mine",["https://editor.torn.com/2f65c632-7bae-4cdd-a6d1-ccbc9a305f56-3608977.png"]],
      [null,null,"Seven goblins (Do Re Mi Fa Sol La Ti) each want one thing - the tags on the map say who wants what",["https://editor.torn.com/b5b82f17-4c75-474a-af52-29ff8a2975d1-4241807.png"]],
      [null,null,"Fetch each item from the mine carts and fast travel back. One item at a time - pushing a cart rolls you back down to the goblins",["https://editor.torn.com/f9b1440c-3040-4b0a-aac7-98663ee57c62-4241807.png"]],
      [118,-134,"When all seven are happy, talk to A Minor again - he gives you the Penguin Necklace. Tap Next once you have it"],
      [125,-165,"IMPORTANT: grab SILVER from a mine cart before you leave - this one, or the one at 111,-158",["https://editor.torn.com/ef16bd1d-762c-4b35-b0ce-6919d0634edf-3608977.png"]],
      [115,-203,"Back to the room of many penguins and talk to a couple of them - they tell you to take the silver to the carnival lady",["https://editor.torn.com/235e1840-24d5-4121-8674-319355c43fee-3608977.png"]],
      [null,null,"Go back to spawn - tap the round arrows next to your coordinates",["https://editor.torn.com/3fda6298-fac0-4d1a-a7ae-b9d77f542329-3608977.png"]],
      [54,9,"The blue marker here takes you to the carnival"],
      [111,27,"Carnival (south east of spawn) - walk east. Dont talk to the people wandering about, the wrong one throws you off the map"],
      [157,27,"Fortune teller's tent - give Madame Delilah the silver and do ALL her dialogue. Step back and forth between her and the chair opposite a few times. \"Currently closed\"? You didnt get the necklace",["https://editor.torn.com/7eab5801-b3a5-4f47-b8bb-0667fc050b2c-3608977.png","https://editor.torn.com/f2162bf7-b482-45c7-a5fe-dc3605e601de-3608977.png"]],
      [null,null,"Her visions: iron bars, great iron gates and towering walls, a guard fast asleep high above the ground"],
      [null,null,"Leave the tent, go north behind it and follow the frozen river. Keep off the big cracks - they drop you in the crystal cave or hospital. At the bridge you cant pass under, get off east, cross the road, go north along the right side of the fence to the footbridge, then back onto the river",["https://editor.torn.com/c8276749-89d2-4a1b-94d1-0a6fdace2483-3608977.png","https://editor.torn.com/1b23cfc0-9596-4113-8052-b4a6bbb4c0de-3608977.png","https://editor.torn.com/e67d57f9-ecfa-4be2-8707-a677ef6d9226-3608977.png","https://editor.torn.com/eec770a9-fee9-4d6e-aa47-61b9ec67ff12-3608977.png"]],
      [176,123,"The crashed car - leave the river here and go north east, the road is very close",["https://editor.torn.com/1c38bb43-2e40-4206-b9c5-e00fb44cbf51-3608977.png"]],
      [183,152,"Follow the road north to the prison",["https://editor.torn.com/0d8bc642-e7c7-4f26-b544-291e1c8699ec-3608977.png"]],
      [184,158,"The main gate - hit the green button on your right to get in. Keep away from the convict, he can fight you back to spawn",["https://editor.torn.com/2a169149-f1cd-4c7f-8957-b7df3790d384-3608977.png"]],
      [178,167,"Go through the hole in the fence and walk all the way round the outside",["https://editor.torn.com/463fa830-271c-4489-9c12-4c0e9274edd9-3608977.png"]],
      [200,157,"The farthest tower (the only one that opens) - go in and climb to the top. Door locked? Go back and finish the fortune teller",["https://editor.torn.com/29196171-58e0-4492-9182-15addc22ad34-3608977.png"]],
      [202,216,"Top of the tower - take the keycard from the left of the sleeping guard. Hug the south wall to the corner then go north, dont walk into the guard",["https://editor.torn.com/4f37c929-5abf-457f-aaed-78026844e347-3608977.png"]],
      [129,227,"Bottom of the tower - swipe the keycard on the small terminal on the left, then go through the big door with the no entry sign",["https://editor.torn.com/7016b98a-3eb4-4b39-a970-caba4486739f-3608977.png"]],
      [137,264,"The cell block - head west along the cells",["https://editor.torn.com/46593a33-0dc4-4bd9-91cb-93163acfaa06-3608977.png"]],
      [41,264,"The 6th cell on the left - swipe your card on the reader to open it",["https://editor.torn.com/0bb612b3-c52f-4a20-a725-57fd96640dbe-3608977.png"]],
      [66,291,"The igloo - talk to the penguin for the globe. You might have to talk to him a few times",["https://editor.torn.com/5a876959-09a1-4187-a354-0ba3525a70bd-3608977.png"]],
    ] },
    { o: "Labyrinth", m: "Chedburn Towers", alt: [], h: "Up the tower, a number quiz, then a jailbreak to the vault.", g: [{"t":"10 globes walkthrough","id":16201437},{"t":"Snow globe guide list","id":16439440}], join: "5ddbf72d9b1c9ed5a02db96b", note: "A player went through this route and it still worked in Dec 2025", tips: ["A friend standing on the cell switch makes the jail part easier","Its a long one - give yourself time"], s: [
      [null,null,"From spawn take the Fast Travel teleport to Chedburn Towers"],
      [null,null,"Go into the lobby and zig zag up the stairs, floor by floor"],
      [null,null,"Number questions: walk on 3 9 5 4 9 2 6 8"],
      [null,null,"In Ched's office go west, then all the way down the stairs on the left side to the check-in room"],
      [null,null,"Go south down the stairs, then east and down the small staircase to the basement"],
      [null,null,"Go east to the cells - last cell top right. Step on the switch and run for it (easier with a friend on the switch)"],
      [null,null,"Follow the tunnel, go left at the fork"],
      [null,null,"Vault room - Chedburn gives you the globe"],
    ] },
    { o: "Car", m: "Kiss My Festivus", alt: ["Kiss My Festivus 19"], h: "Taxi to the Dark Forest, sawmill, a maze and a hidden cliff path.", g: [{"t":"KMF 19 step by step 2025","id":16528200},{"t":"10 globes walkthrough","id":16201437}], join: "5dcad3790bbda5818177f67a", s: [
      [91,1,"Spawn - head north to the taxis"],
      [94,15,"Walk into the taxi for the Dark Forest"],
      [105,-66,"You land at 64,-69 - go a long way east"],
      [115,-79,"South to 105,-73, south-east to 111,-79, then east to here"],
      [117,-73,"Follow the faint blue trail: north 3, west 3, north 3, east 5",["https://editor.torn.com/f92d8e6e-4f37-4717-b358-2a44273b9a86-3746303.jpg"]],
      [114,-86,"South to 117,-83, south-west to here. Then south 2, west 2, diagonal between the tree and the berry bush (the bush kills you) to the snowmobile",["https://editor.torn.com/2ab0ab39-3620-4e9b-9dae-24734a95fb45-3746303.jpg"]],
      [29,-23,"Sawmill - off the platform to here, then wiggle along the path through the trees"],
      [114,-96,"Still in the woods - go north"],
      [114,-91,"The vent - you can go in now"],
      [null,null,"Maze - follow the map in the guide to the drain",["https://editor.torn.com/0b06488e-f676-4868-a231-0661bdf958b7-3746303.jpg","https://editor.torn.com/eaa7a04f-616c-4e2c-ad2a-14899668219c-3746303.jpg","https://editor.torn.com/06f26fed-4026-4b06-aa35-43b8dbfbc8e3-3746303.jpg","https://editor.torn.com/f94ff7b3-d047-4c95-9458-840ccd277ab0-3746303.jpg"]],
      [11,-51,"You pop out at 9,-52 - take the stairs up, go round and sit in the swan"],
      [null,null,"Walk straight a few steps, then to the blue glowing door"],
      [17,-20,"Cliff - run straight. You get stuck here but its the right way. From here: N2, NW1, W2, N2, W2, N2, W1, NW1",["https://editor.torn.com/4ab569f0-b42c-4821-8300-ea463d01176b-3746303.jpg"]],
      [10,-12,"You can see yourself again. Follow the room - either side at the split"],
      [10,14,"Cross the bridge, then west to the next one"],
      [6,19,"Cross it and follow the room to the big room with the boat - in the building on the right, then north"],
      [61,87,"Final room - east to the purple NPC for the Car globe"],
    ] },
    { o: "Gravestone", m: "Holiday Terror", alt: [], h: "Mansion maze, a hidden path, four caves, then Erik the elf.", g: [{"t":"Holiday Terror 2025","id":16526686},{"t":"Video (34:49)","url":"https://www.youtube.com/watch?v=b8_vZjgJhAE&t=2275s"}], join: "5db1c849a86d0d10433ff89d", tips: ["Optional shortcut: after spawn, the crack in the road at 93,18 drops you at a first aid tent near the maze"], s: [
      [28,10,"Spawn - you can skip the hints round town"],
      [35,15,"North-east to the bridge and cross"],
      [120,29,"Far east along the path, north round the game tents, through the car park - maze entrance"],
      [null,null,"First part of the maze (map in the guide), then follow the path to the gap in the hedge",["https://editor.torn.com/ee8cb3d4-7149-4f4f-b74e-72a372a1a656-3746303.jpg","https://editor.torn.com/6f2501da-b2b2-40b7-a081-b9e550c6d3a2-3746303.jpg"]],
      [null,null,"Up the stairs, through the door on the right"],
      [137,-75,"North along the path - careful not to fall off"],
      [null,null,"Hidden path at the end, one wrong step and you start over. Stand on the first tile and tap Start path here, then the arrow does each move: 3 up, 2 left, 2 up, 4 right, 1 down, 3 right, 6 up, 2 left, 1 down, 6 left, 2 down, 2 left, 4 up, 5 right, 4 up",["https://editor.torn.com/9f918ac6-c20d-4123-af83-c3718028f56a-3746303.jpg","https://editor.torn.com/ee56a4da-6af6-4f34-8ac2-bbd4983cace4-3746303.jpg"],"u3 l2 u2 r4 d1 r3 u6 l2 d1 l6 d2 l2 u4 r5 u4"],
      [null,null,"Caves - run to the north wall each time and take: left, left, right, left",["https://editor.torn.com/d6bf91d5-1038-4303-9878-315435daf1db-3746303.jpg"]],
      [101,-76,"Out of the last cave, north-east to this cave - go in"],
      [7,60,"West to Erik the last elf (he wanders) - talk to him for the Gravestone globe"],
    ] },
    { o: "Sawmill", m: "Stanley Hotel", alt: [], h: "Follow the blood trail, then a three-move boss fight.", g: [{"t":"Stanley Hotel 2025","id":16526406},{"t":"10 globes walkthrough","id":16201437}], join: "5dd407720bbda57f1c26faa9", tips: ["End up in the graveyard? Go down to level 3, find the throne room and walk through the throne to get back up"], marks: [[194,77,"","stain 1","cart"],[189,83,"","tools","cart"],[187,86,"","stain 2","cart"],[187,91,"","stain 3","cart"],[191,93,"","stains 4 + 5","cart"],[197,93,"","last stain","cart"]], s: [
      [189,-86,"Spawn - north into the abandoned house along the blood trail (it teleports you)"],
      [188,72,"You land at 193,65. About 5 left, then north to the gate panel. Through the gate and follow the blood"],
      [194,77,"Blood stain 1"],
      [189,83,"Blood stained tools"],
      [187,86,"Blood stain 2"],
      [187,91,"Blood stain 3"],
      [191,93,"Blood stains 4 and 5"],
      [198,94,"Last stain at 197,93 - cave entrance"],
      [null,null,"Fight: shield first, then the swords, then the blue magic. If it glitches, refresh and carry on",["https://editor.torn.com/3e8ef268-0c25-4b2b-a662-29d0dd65dce9-3746303.jpg"]],
      [null,null,"Worker Bob gives you the Sawmill globe. Way out is the north-east corner"],
    ] },
    { o: "House", m: "Pokemon CT v2.0", alt: ["Pokemon CT","Pokemon"], h: "Pokemon Red/Blue style - catch two Pokemon, then beat Brock.", g: [{"t":"Pokemon CT v2.0 2025","id":16526269},{"t":"Brock fight","id":16254453}], join: "5f8db38fb7015a05a01b9312", tips: ["Battle controls: up = skill / Pokeball, left = heal, right = attack, down = run / switch","Heal when you drop to about 33 HP. Attacks can miss, so adjust as you go","Easier on desktop - you can see both health bars properly","Lose a battle and you go back to the Poke Center - just walk back and carry on"], s: [
      [9,-56,"Down the stairs"],
      [11,-84,"South out of the house, then north to here and keep going north"],
      [null,null,"Oak's home: talk to him, take the Pokeball off the table, talk to him again, leave"],
      [null,null,"Practice battle - attack (right), heal (left), repeat. Losing doesnt matter"],
      [35,-76,"North to the crossroad"],
      [35,-49,"North-west to the gap (another battle, lose and you go to the Poke Center), zig zag through the wall gaps"],
      [44,-31,"North into Viridian - Poke Mart, get Oak's parcel. You come out at 89,-31"],
      [83,-94,"Back to Oak's home with the parcel"],
      [null,null,"North on the path - catch a Rattata (get it low, then catch, dont knock it out)"],
      [124,6,"North into Viridian, past the elves"],
      [123,18,"North out of Viridian - building into Viridian Forest"],
      [null,null,"Tall grass up north - catch a Metapod. Antidote at 92,88. Beat the Pidgeotto (hit, heal) and Metapod turns into Butterfree"],
      [121,84,"North on Route 2, round the right of the grass to Pewter City - the gym is the house with lights"],
      [null,null,"Brock: hit, heal. When Onix starts Bide dont attack - heal or Tail Whip, Bide hits back double. After Bide, Butterfree's Confusion. Electric does nothing to Onix"],
      [null,null,"Talk to Professor Oak for the House globe"],
    ] },
    { o: "Ship Wheel", m: "Among Us", alt: ["Among Us +50% loot","Among Us in Torn"], h: "Three maps, a red button meeting in each.", g: [{"t":"2026 answers thread","id":16631867},{"t":"10 globes walkthrough","id":16201437},{"t":"Among Us answers","id":16202396}], join: "5fadac5ca3778521ed06d5bb", note: "Same answers confirmed again in Dec 2026", tips: ["The picture for the map 2 answers in the old guide is wrong, the answers themselves are right","Keep getting sent to the medbay? Move right to the next question after each answer instead of answering the same one again","Map 3 in the 2026 thread is a kill order: green, red, yellow, purple, black, brown, pink, orange, white. The text tells you which colour is A, B, C or D"], marks: [[502,-1,"","D B A A D D B B B C A D D D, then B","cart"],[571,32,"","B B A C B D C, then A","cart"],[356,173,"","C C A D A B B C D","cart"]], s: [
      [null,null,"Answers change sometimes, but the red buttons dont move"],
      [399,12,"Teleport into Map 1"],
      [502,-1,"Red button. Answers: D B A A D D B B B C A D D D, final B (green)"],
      [556,24,"Map 2 - south then east into the vent"],
      [571,32,"Red button. Answers: B B A C B D C, final A (white)"],
      [345,170,"Map 3 - south a little, then the vent on your left"],
      [356,173,"Red button in the office. Answers: C C A D A B B C D"],
      [null,null,"Go into the PEEP SHOW for the Ship Wheel"],
    ] },
    { o: "Gargoyle", m: "DoggoQuest", alt: ["Doggo Quest"], h: "A dungeon, floor by floor, to Rudolph.", g: [{"t":"DoggoQuest fast 2025","id":16525696},{"t":"DoggoQuest 2025","id":16526458}], join: "5fe73b1684282e491c4c917e", tips: ["Rudolph can be fussy - if the globe doesnt show up, step away and back again, and check your inventory"], s: [
      [null,null,"Only one way out - east and south to the next map"],
      [null,null,"Floor 1: kill the first mob in the right corner, then the next two on the way to the stairs",["https://editor.torn.com/23ac975f-a0c8-4f12-a563-72b856c7d2cd-3196349.png"]],
      [null,null,"Floor 2: west to the stairs"],
      [null,null,"Floor 3: kill the south-east mob and the next one south and west of it",["https://editor.torn.com/be14f62d-cc94-46d1-8316-43fafef18ed0-3196349.png"]],
      [null,null,"Floor 4: hidden path behind the curtains - touch the red thing at the end",["https://editor.torn.com/4cf9edb3-f385-469a-9af5-09a3b46e91a3-3196349.png"]],
      [null,null,"Floor 5: round the cross to the stairs"],
      [null,null,"Floor 6: kill the doggo, then back up to floor 5",["https://editor.torn.com/38f8d87b-8617-4a0e-85fd-500d2633c629-3196349.png"]],
      [null,null,"Floor 5 has changed - stairs in the middle of the cross",["https://editor.torn.com/d0123bab-055a-49f2-ba9f-6afc2cc86acd-3196349.png"]],
      [null,null,"Down the red carpet to Rudolph. If hes asleep, step east or west and back to him",["https://editor.torn.com/6c42d76d-2fb3-4b93-a252-868b1dc3f1f7-3196349.png"]],
    ] },
    { o: "Skates", m: "Winter in Gatlin", alt: [], h: "Seven hidden elves in order, then a police station and a number code.", g: [{"t":"Gatlin guide (pictures)","id":16310684},{"t":"Winter in Gatlin 2025","id":16525977},{"t":"Police station path","id":16255086}], join: "5db19d3b0bbda5ba2672c0db", tips: ["Elves only count in order. No snowflakes in an elf's message means you missed the one before. Fail the code at #2 = missed elf 1, fail at #9 = missed elf 4","Bus stops: H hospital, I start / ice cave / farm / tree, T town / Christmas tree / police station / mansion","Shot at the police station? Walk south west to the gate hole at 102,85 and go round the back again","Loot can hide behind buildings - a loot helper script helps"], marks: [[49,72,"","elf 1","cart"],[147,65,"","elf 2","cart"],[16,69,"","elf 3","cart"],[86,63,"","elf 4","cart"],[31,80,"","elf 5","cart"],[143,486,"","elf 6","cart"],[55,461,"","elf 7","cart"],[65,63,"","geese","bad"]], s: [
      [49,72,"Talk to the first elf at the start",["https://i.snipboard.io/caxvqO.jpg"]],
      [41,84,"Head north on the west road - past the car/truck on the left and past the gate"],
      [40,90,"The cave - go in, follow the path south/south east, past the stairwell, then west to the igloo"],
      [147,65,"From the igloo entrance head north inside - elf 2",["https://i.snipboard.io/lpx8hU.jpg"]],
      [30,67,"Out of the cave, south towards the start, then south west to the farm",["https://i.snipboard.io/3f14Qk.jpg"]],
      [7,71,"The barn entrance (red door)",["https://editor.torn.com/1197f5c5-0523-4a6c-885a-d742dfe11533-3746303.jpg"]],
      [16,69,"Elf 3 - go straight to the back then straight down, dont turn or you hit the hay",["https://i.snipboard.io/UrgE1F.jpg","https://i.snipboard.io/i0ZfUV.jpg"]],
      [63,68,"From the farm head east past the start, along the fence to the hole",["https://i.snipboard.io/VUy7PD.jpg"]],
      [88,65,"East to the main tree - the way in starts at the top arrow"],
      [86,63,"Follow the arrow path - elf 4",["https://i.snipboard.io/GHoSOm.jpg"]],
      [33,72,"Back to the farm (tree with a chainsaw). Ignore the elves left of the trees, they are a distraction"],
      [26,73,"Walk to here (up 2, left 2, down 1, left 5 from the chainsaw tree)",["https://i.snipboard.io/husoTb.jpg","https://editor.torn.com/a54b4989-27eb-4496-8e80-72ec1a34d13d-3746303.jpg","https://editor.torn.com/566827b6-2022-4396-94f1-a912aeaf3887-3746303.jpg"],[[33,74],[31,74],[31,73],[26,73]]],
      [31,80,"Then go top right / diagonally through the trees - elf 5. Use the respawn button if you get stuck",["https://i.snipboard.io/IP6xnu.jpg","https://editor.torn.com/680ba95d-d855-4383-bfc2-29ad82226c84-3746303.jpg","https://editor.torn.com/411eb2cd-c4b5-4a18-8ce2-47ab16263a6d-3746303.jpg"]],
      [63,68,"Back east past the start to the fence hole again. Avoid the geese at 65,63"],
      [87,57,"South east along the south fence to the opening"],
      [109,48,"South east along the bigger fence to the next opening"],
      [109,41,"Walk round the building (either side) to the entrance",["https://i.snipboard.io/Nr35El.jpg"]],
      [143,486,"Inside, head north into another room, then south / south west - elf 6. Dont touch the monsters yet"],
      [null,null,"Now walk into the geese in the aisle below on purpose - they send you to the hospital",["https://i.snipboard.io/3yqVD7.jpg"]],
      [44,464,"Hospital: head south, east past the exit, then north - the grey vent top left. Go in and walk east"],
      [55,461,"At the end of the arrow, go down out of the vent into the new room - elf 7",["https://i.snipboard.io/is78JV.jpg","https://i.snipboard.io/ulBJ0L.jpg"]],
      [48,447,"Leave the hospital - back through the vent and south to the exit"],
      [154,22,"Bus stop - pick T for town"],
      [102,75,"Town bus stop - head north east to the police station (111,84)"],
      [112,88,"Round the back of the station (footsteps in the picture). To not get shot: 6 right, 3 up, 2 left, 2 up, 7 right, 2 down, 1 left, 3 down, 1 right",["https://i.snipboard.io/4DxzOU.jpg","https://editor.torn.com/2a874284-081d-4e77-b2a7-16ab898465b8-3746303.jpg"]],
      [123,88,"Follow the arrow round the back so you dont get seen. After the last step right, head south to the last building - keep to the west side to avoid the geese on the east",null,[[118,88],[118,91],[116,91],[116,93],[123,93],[123,91],[122,91],[122,88],[123,88]]],
      [121,82,"Go in and walk to the centre platform (green ring)"],
      [null,null,"Numbers room - walk straight into 2 1 6 9 8 3 7. No diagonals, they can mess it up. Fail on a number = you missed that elf",["https://editor.torn.com/02aad7fd-0a6c-47c9-88ed-72bf367850ba-3746303.jpg"]],
      [null,null,"Grab the bag for the Skates globe. Way out is the red ring top right"],
    ] },
    { o: "Puzzle", m: "Kidnapped Santa", alt: [], h: "Ferry to Fantasy Island, House of Terror, then a tile maze under the grotto.", g: [{"t":"Kidnapped Santa 2025","id":16526469},{"t":"10 globes walkthrough","id":16201437}], join: "5f8f1fce15d0f81cb74d138d", tips: ["Jailed or in hospital? Head west back to the road and carry on"], s: [
      [112,-15,"From the main house a couple of steps forward, east, then south to the main road"],
      [124,-29,"West 4, south past the maze, then east - the elf at the boat"],
      [null,null,"Swan boat to Fantasy Island - follow the path to the ticket booth and use the BLUE gate. Avoid the wandering NPC"],
      [137,-85,"South on the main road (no side streets), past the bumper cars - House of Terror"],
      [164,-82,"North - cave at the back of the room"],
      [133,-3,"Through the cave, out the side of the mountain, round to Santa's Grotto entrance"],
      [168,4,"North to the tables, then west round the room - the stairs"],
      [null,null,"Avoid the Grinch and any odd looking tiles: E6, N1, E2, S1, E2, N1, E2, S3, W1, S2, E4, N1, E1, N2, then run through the gate",["https://editor.torn.com/e196a181-4730-4121-a41a-d4e387120bde-3746303.png"]],
      [null,null,"Talk to the gingerbread man for the Puzzle globe"],
    ] },
    { o: "Fairground", m: "Maltese Snow Globe", alt: ["Maltese"], h: "Boats, Lego Land, a button order, a black room and a column puzzle.", g: [{"t":"Picture walkthrough","id":16254804},{"t":"Rough guide (pictures)","id":16254445}], join: "5fff933ec57728037c0d6f79", note: "A player went through this route and it still worked in Dec 2025. The last few steps are from a 2021 picture walkthrough", tips: ["Columns the easy way - doors in this order: left, right, left, middle, right, middle, left, right, middle, left, middle, right, left, right","Black room: roughly up up right right up up right right up, and follow the hints on the left","At the three doors, follow the written left / right order, not the pictures","Last room: walk through the purple curtains, then left"], s: [
      [null,null,"Leave the main building, go east to the first junction, then all the way south to the dock",["https://i.snipboard.io/ACO1fy.jpg","https://i.snipboard.io/KVseI1.jpg","https://s2.loli.net/2021/12/17/mcTZRhEyVlUjn2K.png","https://s2.loli.net/2021/12/17/DpQ4eWkBC5jhnqS.png"]],
      [100,451,"Dock entrance",["https://i.snipboard.io/2zwn7j.jpg","https://s2.loli.net/2021/12/17/jURkBEg69xupIw3.png"]],
      [null,null,"Go west to the Flamingo boat and get on",["https://i.snipboard.io/kcGnXh.jpg"]],
      [null,null,"After crossing head east to Lego Land - walk through all 12 sections, then keep east on the path",["https://i.snipboard.io/wmRQGX.jpg","https://i.snipboard.io/VjEGqv.jpg","https://s2.loli.net/2021/12/17/2noZGrDkCz4mFsd.png"]],
      [null,null,"Get on the boat",["https://i.snipboard.io/3MGxyg.jpg"]],
      [901,486,"Bank - head for the top left stairwell",["https://i.snipboard.io/pTgi1q.jpg","https://s2.loli.net/2021/12/17/cWu4fPehIYwCDzl.png","https://s2.loli.net/2021/12/17/ZPJR2xlKAoMIqUp.png"]],
      [null,null,"Stairwell buttons in this order: B D C E F G C A",["https://i.snipboard.io/RrKqb2.jpg","https://s2.loli.net/2021/12/17/C4XvKAh1LleGgOJ.png"]],
      [null,null,"Black room: roughly up up right right up up right right up, follow the hints on the left wall, into the building and along the path out",["https://i.snipboard.io/DuZBhb.jpg","https://s2.loli.net/2021/12/17/cTy63GsmE8XBMhF.png","https://s2.loli.net/2021/12/17/RpF7EiXbhgjaqm5.png"]],
      [null,null,"Columns: move 1,2,3 from the far left to the far right. Columns read left | middle | right",["https://i.snipboard.io/nDRyqT.jpg","https://s2.loli.net/2021/12/17/LOobAqsS6fivDun.png"]],
      [null,null,"Enter the column with 1,2,3 (1 lights up), then the far right: 2,3 | - | 1"],
      [null,null,"Far left, then the middle: 3 | 2 | 1"],
      [null,null,"Column with 1, then column with 2: 3 | 1,2 | -"],
      [null,null,"Column with 3, then the empty one: - | 1,2 | 3"],
      [null,null,"Column with 1,2, then the empty one: 1 | 2 | 3"],
      [null,null,"Column with 2, then column with 3: 1 | - | 2,3"],
      [null,null,"Column with 1, then column with 2,3: - | - | 1,2,3. If the globe isnt here, carry on to the next bits from the picture walkthrough"],
      [null,null,"Warehouse with the SOLD crates: loop round the left side and down, then east to the hatch on the right",["https://s2.loli.net/2021/12/17/gwS8B4x5lUf91np.png"]],
      [null,null,"Snowy cliffs: go in the caves in the numbered order on the picture",["https://s2.loli.net/2021/12/17/FrXBcWmetYzhKSC.png"]],
      [null,null,"Back in town: west, then south down the road to the hedge maze entrance",["https://s2.loli.net/2021/12/17/INiOS7W6oAZlFuB.png"]],
      [null,null,"Hedge maze: follow the red line in the picture to the stage in the middle",["https://s2.loli.net/2021/12/17/ospk9hCIPKYlTnd.png"]],
      [null,null,"Last room: follow the arrows round to the purple curtains, go through them, then left for the globe",["https://s2.loli.net/2021/12/17/jmLStAZgaOFWDIf.png"]],
    ] },
    { o: "Jail", m: "Long Way From Home", alt: [], h: "This map is gone - the Jail globe now comes as a rare drop from Santa.", g: [{"t":"Video walkthrough","id":16254408}], gone: true, s: [] },
    { o: "Tree", m: "Random drop", alt: [], h: "Christmas Town used to give this one. Since 2026 the map gives the Candy Cane globe instead, and the Tree globe is a random drop like other ornaments.", g: [{"t":"List of all snowglobe guides 2026","id":16526464}], gone: true, s: [] },
    { o: "Twinkle", m: "Police Navidad", alt: [], h: "Sewers, a factory, a cemetery and a clown-filled finale.", g: [{"t":"Police Navidad 2025","id":16526651},{"t":"Police Navidad (MrOnion)","id":16373921}], join: "61c618fdde77a73e6f726897", marks: [[140,-491,"","honey barrels","cart"],[264,-488,"","whiteboard","cart"],[586,-484,"","throne","cart"],[490,-472,"","clowns","bad"]], s: [
      [6,-463,"You start in the bathroom - leave the house"],
      [67,441,"East to the end of the road, south, east - the house you need"],
      [30,-484,"Through the house - talk to the elf"],
      [34,-485,"East bathroom - step on the sewer drain"],
      [null,null,"Press the green button south of where you land. Keep off the e-drink barrels, they drown you"],
      [101,-486,"Loading dock door in the north-east corner (die and you must press the button again). North-east up the stairs to the truck, side door"],
      [null,null,"South to the stairs"],
      [140,-491,"Up, east to the honey barrels - walk onto them"],
      [164,-484,"Back west, north to the next stairs, down and east to the stairs going down - avoid the bear"],
      [null,null,"East to the end, north to the back wall - panel with the yellow warning sign"],
      [null,null,"South-east through the door that just opened"],
      [264,-488,"East to the room with the whiteboard - announce free food"],
      [null,null,"Back, first room on the north wall - stand right of the crate and click it to hide",["https://editor.torn.com/fbb9bd61-187d-45a9-a3e6-bdb31661c229-3746303.jpg"]],
      [null,null,"West to the next room - the hazmat suit at the far back right",["https://editor.torn.com/9056cee7-98c3-44e7-8e4e-5ba24ded0198-3746303.jpg"]],
      [null,null,"North room, east doorway - the green glowing rod"],
      [null,null,"Back to the hiding room - drop the rod in the boiler"],
      [364,-486,"Through the kitchen and out the back (no slimes) - cemetery, north to here"],
      [400,-492,"East to the keypad without being seen, then east and south to the coffin for the code, and back to the keypad"],
      [null,null,"Through the gate - walk behind the table with the strange book to the wall"],
      [456,-493,"Out the gate, east, north to the doors, then east out to the parking lot"],
      [null,null,"Without being seen: N5, E4, N6, W3, N2 - back of the truck",["https://editor.torn.com/20941dfe-5ed7-44ce-9440-88e2fdeea24f-3746303.jpg"]],
      [490,-472,"North to this room - keep away from the clowns"],
      [473,-474,"West to Mrs Claus's bedroom (dont go near her), north side into the bathroom - floor grate"],
      [null,null,"South through the dining room (no slimes) to the kitchen panel - along the south wall, east, then up north round the elves",["https://editor.torn.com/1b28249d-788b-430c-8484-4d6745bb95f5-3746303.jpg"]],
      [null,null,"South-east exit, east towards the parking lot - walk into the clowns this time"],
      [586,-484,"North to the throne room - sit on the throne"],
      [null,null,"North behind you into the vault - Twinkle Toes gives you the globe"],
    ] },
    { o: "Industrial", m: "Goblin King Quest", alt: ["Goblin King"], h: "Jail, a getaway car, a house with a code, a maze, then the goblins.", g: [{"t":"Goblin King 2025","id":16526437},{"t":"Goblin King (Mungy)","id":16310364}], join: "61c9b5b6afb19d541f0746f8", tips: ["Stuck in the maze? Another player went clockwise to the outer ring, then round the outer edge anticlockwise"], s: [
      [485,-2,"Start. North to the grounds keeper - he says Chopper has the CCTV code"],
      [484,-36,"South to here, then west to the jail. Getting caught by the officer gets you in"],
      [null,null,"Inside go west, the green button opens the gate - talk to Chopper"],
      [null,null,"North past the car to the beer tent for the code, then into the car from the front left. If the NPCs are bugged, just go to the car"],
      [null,null,"Make a keycard at the computer, back in the car"],
      [471,-32,"North, press the green button, through the gate"],
      [null,null,"Into the house by the open door on the right. Motion detector code 1066 (it can change)"],
      [null,null,"Back outside - south-east past the snowmobile, east to the purple car beside the house. Search it"],
      [null,null,"You wake up somewhere else - stairs on the right up to the helipad"],
      [482,-108,"Into the building. The clock in the living room, then the folding curtain in the bedroom"],
      [null,null,"Ladder into the maze: straight on, left all the way down to the wall, then far east. North to the dead end, west to the dead end, then follow the room",["https://editor.torn.com/68962ccf-c3c9-40c8-927b-de8f32e93995-3746303.jpg","https://editor.torn.com/56962c0a-9ca2-441c-bd6c-fcffd33a1946-3746303.jpg","https://editor.torn.com/92d8e546-7dc6-42ef-be28-5f51c5392dc1-3746303.jpg"]],
      [593,-58,"Cave entrance at the end"],
      [null,null,"North to the split, south-east down the stairs. Step on the red circle (every colour ends up in the same place)",["https://editor.torn.com/519ab283-a232-4864-8ae9-7908492b05aa-3746303.jpg"]],
      [null,null,"Zig zag through, press the button, through the gate",["https://editor.torn.com/f9e8d73c-6d65-4e54-aaa3-75bb43ce15df-3746303.jpg"]],
      [null,null,"Walk forward through the beasts - the goblin gives you the Industrial globe"],
    ] },
    { o: "Scarecrow", m: "Rickmas Torn", alt: ["Rickmas Town","Rickmas"], h: "Shortcut through the fortune teller's tent - under a minute.", g: [{"t":"30 second snow globe","id":16526480},{"t":"Rickmas guide (pictures)","id":16310708},{"t":"Rickmas all adventures","id":16310724},{"t":"Backrooms escape","id":16632170}], join: "61e05a61dfbf5c4f5d177792", tips: ["Stuck in the Backrooms? Either finish the 2026 story or use the reset button next to your coords - it has a 15 minute cooldown, even if you used it on another map","Backrooms story: elevators at 712,428 (Backrooms), 892,415 (Poolrooms) and 955,314 (Greenrooms). They only work once you have walked enough to get through the dialogue. Then find the Data Center exit"], marks: [[712,428,"","elevator","cart"],[892,415,"","elevator","cart"],[955,314,"","elevator","cart"]], s: [
      [500,0,"Spawn - go right to the first junction, then down",["https://editor.torn.com/e0ec0341-f60a-4c43-aa4e-6a9952f220ed-3879604.png"]],
      [525,-11,"Fortune teller's tent - it takes you to the globe room"],
      [null,null,"Go right until you find Rick"],
    ] },
    { o: "Ambulance", m: "Christmystery Town", alt: ["Christmystery"], h: "A key, a maze, Penelope the hamster, then accuse the right person.", g: [{"t":"Easy Christmystery guide","id":16525755},{"t":"Christmystery solved","id":16439037}], join: "6508e6b190cd280ff30ba4ba", q: "joinToMap", tips: ["The maze is easy if you keep left","The guide still worked for players in Dec 2026"], s: [
      [null,null,"Follow the faint blue trail into Leslie's house",["https://i.snipboard.io/ESBI4M.jpg"]],
      [null,null,"First room on the right - the waiter gives you a key",["https://i.snipboard.io/FhyiCu.jpg"]],
      [993,-483,"Backyard door (top right room) - unlock it",["https://i.snipboard.io/b2pQur.jpg"]],
      [973,-451,"Top left of the backyard - maze entrance",["https://i.snipboard.io/ZBeEgy.jpg"]],
      [972,-486,"Maze end (video in the guide). Through the invisible wall, talk to the hamster and get Penelope",["https://i.snipboard.io/e7ikWY.jpg"]],
      [null,null,"Back through the wall to the police chief in the room below the hallway",["https://i.snipboard.io/zSTiv9.jpg"]],
      [null,null,"Accuse Amanda (far left) - walk into her question mark (guide says 936, 491), then back to the chief"],
      [null,null,"Talk to the officer on the right for the globe",["https://i.snipboard.io/cJajnU.jpg"]],
    ] },
    { o: "Seraphim", m: "Legend of Torn", alt: [], h: "Zelda style adventure, rebuilt and much bigger for 2026. The map maker posted a shortcut to the globe.", g: [{"t":"2026 speed run guide (map maker)","id":16631093},{"t":"Full map overview (map maker)","id":16632530},{"t":"Map maker's Discord","url":"https://discord.gg/9PB9cYUWH4"},{"t":"2026 announcement","id":16616842},{"t":"Old 2024 guide","id":16439435}], join: "5fe0f7b0b77f506cf56dddda", q: "joinToMap", warn: "Shortcut from the map maker - it skips the 10 dungeons. No coords in the guide, so follow the pictures and tap Next", tips: ["Report problems with this map to its maker on Discord, not the Torn bug forum","Lost in the hidden forest? The way out is down, left, up, left, up, left","After getting the gauntlet you can respawn as a shortcut to the furry rocks teleport","A witch hides in one of the bushes just before the forest","Graveyard: check you are on the grave from the picture - one player lost 35 minutes on the wrong one","Last room: grab the keys behind the curtains to open the bone gates. You run out of energy and have to go back, but you keep the keys","Axe chest says empty? Nobody has an answer yet - ask in the thread or the map maker's Discord"], s: [
      [436,153,"From the home cave go to the ROOT dungeon entrance (dead trees round a dark doorway) - follow the red line in the picture",["https://editor.torn.com/0016346a-3c67-417b-9637-7daea552fae6-2340613.png"]],
      [510,80,"In the ROOT dungeon follow the path in the picture to dodge the enemies - the AXE chest is here",["https://editor.torn.com/4d1a7f5b-5560-457c-bb64-0f53a0ff16b6-2340613.png"]],
      [null,null,"Go back out the same way you came in"],
      [null,null,"The axe lets you walk through bushes - head to the bush in the picture",["https://editor.torn.com/0974f109-2f59-4565-a08a-ff866031854e-2340613.png"]],
      [null,null,"Inside the bush, get MAOL'S GAUNTLET from the chest"],
      [null,null,"Head south west between the furry rocks into the teleport (or respawn - it is a shortcut to here). It is a 3 way portal: it stops somewhere else first, so go back in where you came in / use the portal again. End up in a forest? Straight back through the portal",["https://editor.torn.com/d1470cc2-bb96-47ef-8c4b-ab303bd7384b-2340613.png"]],
      [null,null,"Go down and through the hidden tunnel to the graveyard. Step ON the grave below first, then step up into the tombstone - just walking to the headstone does nothing",["https://editor.torn.com/008d68c0-9319-4799-ba14-7ec9be7ef766-2340613.png","https://editor.torn.com/a7d946ff-2425-450d-b8ac-990c8054d5e2-2340613.png"]],
      [null,null,"The NPC in the next room gives you the globe. Got it in 2024? Then you already have it"],
    ] },
    { o: "Angel", m: "Tinselwood", alt: ["Tinseltown"], h: "New for 2026 by Joecappa and Swedeheart. A big village with 11 quests hiding 7 keys - hand them to Jingle on the stage.", g: [{"t":"Tinselwood thread (map makers)","url":"https://www.torn.com/forums.php#/p=threads&f=13&t=16631233&b=0&a=0"},{"t":"Complete Tinseltown guide (Scarlet)","id":16631933},{"t":"Tinseltown guide (Kasto)","id":16631767}], warn: "Community steps from the finished Tinseltown guide. The map maker has moved some keys and the elf since, so if a spot is empty look nearby", tips: ["Only 7 of the 11 quests hold a key, and the makers aren't saying which","Talking to the head elf at 350,156 doesnt give the globe - all 7 keys go to Jingle at 500,0","Piano at 509,3 has a hedge maze clue but you dont need it","Santa saying a ticket is required just means you havent got it yet - get all 3 (mirrors, trivia, wheel) then go back to him","Hidden ornament: in the pile of presents at the bottom right of Santa's grotto","Jingle says check the piano? 95% of the time you are missing the key from Santa's Grotto at 540,72 - go back and get it","Crystal glow faded? Go back to the two bridges and walk the crystals again without touching any plants","Mirrors the other way round: 2nd right, 3rd right, 1st right, 3rd left, 2nd left, 1st right - left side counted out from the middle. Same mirrors","Go to Santa's Grotto (540,72) before the fortune teller or the mirrors wont work","Read everything - thousands of squares have text, some of it hints","Hidden ornaments (diamond, ruby etc) get moved after people find them - not needed for the globe","Side stuff (casino, fishing derby) isn't needed for the globe either"], strict: true, hold: [9,10,11], marks: [[305,43,"","rat","bad"],[311,44,"","rat","bad"],[314,41,"","rat","bad"],[537,-26,"","grave 1 Baker","cart"],[551,-28,"","grave 2 Sailor","cart"],[535,-32,"","grave 3 Twins","cart"],[555,-28,"","grave 4 Mayor","cart"],[544,-29,"","5 Skeleton","cart"],[297,52,"","elf","cart"],[307,53,"","battery","cart"],[283,53,"","apple bush","cart"],[315,39,"","spark plug","cart"],[290,35,"","tyre","cart"],[319,128,"","fire","cart"],[315,134,"","ice","cart"],[317,129,"","elf","cart"],[362,128,"","crystals","cart"],[315,150,"","beaver","cart"],[383,154,"","fishing rod","cart"],[388,149,"","fishing spot","cart"],[350,156,"","head elf","cart"],[544,29,"","fortune teller","cart"],[522,59,"","circus A C B A C B","cart"],[554,45,"","wheel","cart"],[540,72,"","Santa grotto","cart"],[509,3,"","piano","cart"],[500,0,"","Jingle","cart"],[492,8,"","penguin","cart"]], items: [["Key 1 penguin",[[492,8]]],["Key 2 Clara",[]],["Key 3 Santa",[]],["Key 4 skeleton",[]],["Key 5 car",[]],["Key 6 head elf",[]],["Key 7 maze elf",[[636,-26]]],["Cave: ice",[]],["Cave: crystals",[]],["Cave: beaver",[]],["Cave: fish",[]]], join: "6949702ba97d1e63b80ac10e", s: [
      [null,null,"Start in the town square and talk to Jingle, the main elf. Tap Next after"],
      [492,8,"Key 1: the penguin by the big tree and the sleigh. Do this first - skipping it can lock you out of the globe later"],
      [433,-111,"Clara's house - go in and wander round until you find her diary"],
      [374,-95,"The diary - read it (inside her house, the coords jump when you go in)"],
      [378,-99,"Talk to the girl (Clara) in the bottom right of the same bedroom for her key. No key? Talk to her again"],
      [null,null,"Key 2 done. Go south in the same house - the tunnel entrance has a round lid. Follow it all the way out"],
      [540,72,"Key 3 (golden tickets): talk to Santa in the grotto first or the mirrors wont work. He lists the tickets you still need (\"spin the wheel ticket required\" etc) - thats normal, just carry on to the fortune teller"],
      [544,29,"Fortune teller's tent - talk to her, then the mirror challenge entrance is in the top right corner"],
      [null,null,"Mirrors (6 in a row, count from the left): 5th, 6th, 4th, 1st, 2nd, then 4th again - gets you a golden ticket. A wrong mirror throws you out of the tent, so go back in and start again"],
      [522,59,"The circus - answers are A, C, B, A, C, B. Tap Next once you have the ticket"],
      [554,45,"Spin the wheel - keep walking in and out of the entrance, its random and can take a lot of goes. Tap Next once you actually have the ticket"],
      [540,72,"Back to Santa's Grotto with all 3 tickets for key 3 (tap Next once he gives it) - dont skip this or Jingle wont take your keys"],
      [537,-26,"Key 4, cemetery (entrance 545,-37): the baker's grave first"],
      [551,-28,"Then the sailor's grave"],
      [535,-32,"Then the twins' grave"],
      [555,-28,"Then the mayor's grave"],
      [544,-29,"Now the skeleton - it gives you key 4"],
      [504,22,"Key 5, the rusty cars"],
      [297,52,"Talk to the elf"],
      [307,53,"Take the battery"],
      [283,53,"Get the apple - it is in a double looking bush next to a house on the west side. Feed it to Bessie the pig, north of the car"],
      [null,null,"Rats at 305,43, 311,44 and 314,41 - go round them. Tap Next"],
      [315,39,"The spark plug"],
      [290,35,"The tyre"],
      [297,52,"Back to the elf and get in the car for key 5"],
      [484,28,"Key 6, the cave entrance. It is pitch black inside"],
      [400,70,"You land here in the dark maze. Dont wander - the arrow takes you one turn at a time"],
      [403,85,"Out of the dark maze. Check your coords after every turn, walls are invisible",null,[[400,71],[395,71],[395,79],[397,79],[397,73],[402,73],[402,70],[404,70],[404,75],[399,75],[399,79],[406,79],[406,81],[403,81],[403,83],[406,83],[406,85],[403,85]]],
      [null,null,"Head north, and at the two bridges take the left one"],
      [319,128,"The fire - go in and out a few times until your hands are warm enough to melt ice"],
      [315,134,"Melt the ice here for a globe"],
      [317,129,"Back to the elf"],
      [362,128,"Back to the two bridges and take the right one - the next globe is at the far right end of the crystals. Dont touch the plants"],
      [323,154,"Go north then west to the elf here (the guide says 523,154 - thats a typo)"],
      [315,150,"The beaver in the bottom left is the beast"],
      [383,154,"Go back east and take a fishing rod"],
      [388,149,"Fish here - it can take a few goes"],
      [350,156,"The head elf - he needs all 4 cave globes (ice, crystals, beaver, fish) and gives key 6. Missing one? Check you melted the ice block"],
      [558,-6,"Key 7, the hedge maze. Take the south path - with Follow route on, the arrow takes you turn by turn along the red line in the picture",["https://editor.torn.com/8c406ad4-6b6a-465f-a632-dae78751ae3d-2867594.png"]],
      [632,-2,"The fun house with the lit up round arch. Head east from here to the top right corner",null,[[563,-6,1],[568,-7,1],[568,-27,1],[571,-26,1],[571,-24,1],[573,-24,1],[574,-26,1],[576,-26,1],[576,-24,1],[579,-23,1],[579,-20,1],[589,-20,1],[589,-17,1],[585,-17,1],[585,-8,1],[590,-8,1],[590,-6,1],[594,-6,1],[596,-5,1],[596,-2,1],[599,-2,1],[599,1,1],[601,1,1],[601,3,1],[606,3,1],[606,-1,1],[610,-2,1],[610,6,1],[607,6,1],[607,9,1],[602,9,1],[601,16,1],[615,16,1],[615,10,1],[613,10,1],[613,-5,1],[606,-5,1],[606,-8,1],[604,-8,1],[604,-14,1],[610,-14,1],[610,-12,1],[613,-12,1],[613,-17,1],[609,-17,1],[608,-21,1],[609,-24,1],[611,-24,1],[611,-21,1],[621,-21,1],[622,-18,1],[618,-18,1],[618,-8,1],[623,-8,1],[623,-6,1],[625,-6,1],[629,-5,1],[629,-3,1],[632,-3,1]]],
      [647,2,"South to the long red circus truck, then keep on the main route to the three wooden bridges",null,[[635,-2,1],[635,3,1],[640,3,1],[640,-2,1],[643,-2,1],[643,7,1],[641,7,1],[641,9,1],[635,10,1],[635,16,1],[649,16,1],[649,10,1],[646,10,1],[646,2,1]]],
      [642,-20,"Red car and coloured lights - two small gaps in the hedges here, easy to miss. A footsteps message means youre close",null,[[646,-5,1],[642,-5,1],[640,-6,1],[640,-8,1],[638,-8,1],[638,-14,1],[641,-14,1],[643,-15,1],[643,-11,1],[646,-11,1],[646,-17,1],[642,-18,1]]],
      [636,-26,"Through the gaps go left - the elf gives key 7",null,[[643,-26,1],[640,-26,1],[640,-24,1],[636,-24,1]]],
      [500,0,"All 7 keys: Jingle on the big stage with the red roof. Hand them in and he teleports you. Took the keys but no teleport? Restart the app or refresh"],
      [51,62,"Buddy by the huge pile of presents gives you the Angel globe"],
    ] },
    { o: "Teddy", m: "Christmas Mountain", alt: [], h: "New for 2026 by STARRgirl. Climb the mountain to Ched's Manor, a maze, then a sleigh taxi. The NPCs give good hints.", g: [{"t":"Christmas Mountain guide","id":16631782},{"t":"Christmas Mountain guide 2","id":16632529}], tips: ["Map is fairly simple - the NPCs hints are good if you get stuck","Players say it takes a few minutes. Watch out for the jumpscare at the end"], join: "69502aeef99cf3b9d20b91c4", s: [
      [423,33,"Head north - this way or through the hole in the wall a bit further right",["https://editor.torn.com/b05d8d63-4286-49cc-ba33-9382654a8d05-3526021.png"]],
      [455,58,"Zig zag up the mountain to Ched's Manor - go in through the O of the sign",["https://editor.torn.com/97986766-2b2e-47b5-9721-596f34708d5c-3526021.png"]],
      [580,74,"In the manor go left and upstairs",["https://editor.torn.com/154f4576-c671-4415-ae17-bfccc94b5f0d-3526021.png"]],
      [731,12,"Maze - go straight forward through to here",["https://editor.torn.com/3b96dacb-9420-4bab-9d9a-17829e05a0cc-3526021.png"]],
      [null,null,"Only one way now - take the sleigh taxi to the last room, talk to the NPC for the orb, then exit",["https://editor.torn.com/5fa0ef4e-1eb3-4e31-a63a-e6bdaa760991-3526021.png"]],
    ] },
    { o: "Krampus", m: "Startorn Valley", alt: ["Startorn"], h: "New snowglobe for 2026, a Stardew Valley map by Qfiffle. Bring six items to the Community Centre and Duke gives you the Krampus globe. No need to visit the Centre until you have all six.", g: [{"t":"Startorn Valley guide (map maker)","id":16632580},{"t":"Startorn quick guide","id":16632661},{"t":"StarTorn Valley guide","id":16632787},{"t":"StarTorn fast guide","id":16633113}], tips: ["Items can go in any order - the steps are just one easy route","Stuck? The TV in the farmhouse hints at whatever you havent done yet, and the glyphs in the Community Centre tell you what still goes there","Presents stop spawning for a while early on - players say its only for the first quarter or so"], strict: true, marks: [[113,76,"","Abby","cart"],[96,22,"","Elliott","cart"],[110,33,"","Penny","cart"],[72,38,"","Sam","cart"],[95,49,"","George","cart"],[95,46,"","Alex","cart"],[18,31,"","holly","cart"],[82,68,"","holly","cart"],[72,64,"","holly","cart"],[77,67,"","holly","cart"],[84,3,"","fishing spot","cart"],[54,34,"","pink flower","cart"],[41,46,"","wood","cart"],[73,63,"","holly","cart"],[45,54,"","farmhouse + TV","cart"],[38,53,"","greenhouse","cart"],[36,54,"","tools","cart"],[47,33,"","Leah","cart"],[85,3,"","Jimmy","cart"],[128,89,"","pickaxe","cart"],[118,89,"","mines","cart"],[91,66,"","community centre","cart"],[85,51,"","Duke","cart"]], items: [["Parsnip",[]],["Wood",[]],["Holly",[[18,31],[82,68],[72,64],[77,67],[73,63]]],["Fish",[]],["Ruby",[]],["Raisins",[]]], s: [
      [42,52,"You spawn here. Farmhouse is at 45,54 and the greenhouse at 38,53. The TV in the farmhouse always hints at something you havent done yet",["https://editor.torn.com/97a5a043-cd25-4df8-bc44-ff20570d37cd-2557282.png","https://editor.torn.com/4aeba2ef-d82b-4843-ac85-59f70db4fdf7-2557282.png","https://editor.torn.com/fea0fe67-5a0f-4a1e-8d20-47f16117b074-2707118.png"]],
      [36,54,"Parsnip: grab the tools outside the greenhouse"],
      [38,53,"Go in the greenhouse. Seeds and tools in the cabinet at the north end, then walk over the planting area until it says youve done all you can",["https://editor.torn.com/9d371682-184c-4365-a47a-a2c03f0a96f8-2557282.png","https://editor.torn.com/2a94c4e9-1e8f-4aa7-9248-bd1b461b03f4-2557282.png"]],
      [45,54,"Farmhouse - sleep in the bed to make a day pass"],
      [38,53,"Back to the greenhouse and water the plants. Then sleep again, come back once more and walk over them to harvest the parsnip (plant, sleep, water, sleep, harvest)"],
      [47,33,"Wood: Leah's house south of the farm. She lends you an axe for a flower",["https://editor.torn.com/05fe5a44-0469-45f1-9a45-4a31ec0df5e8-2557282.png","https://editor.torn.com/b7d45f00-442d-4fa0-b36a-d8e6fa7eabf1-2557282.png"]],
      [54,34,"Pick a pink flower - there is one here (meet Leah first so it counts), then go back to her for the axe",["https://editor.torn.com/d8fc01be-f35f-44a0-8673-862b94784fd8-2557282.png"]],
      [41,46,"Chop wood here until you have 10 - it has to be 10, it says when you cant carry more"],
      [18,31,"Holly: walk into a holly bush - these are in the forest south of the farm (more at the playground by the Community Centre, 82,68)",["https://editor.torn.com/cf6bd341-1f29-4fee-a431-b72cb0183e21-2557282.png","https://editor.torn.com/27e07992-92f7-42e3-a005-6e45369b9421-2557282.png"]],
      [92,33,"Fish: the bridge to the beach"],
      [85,3,"Jimmy at the very bottom of the pier gives you a rod. Fish at 84,3 - 3 goes at most for a (spoiled) trout",["https://editor.torn.com/1d9db03d-bd05-4cde-b13d-bc5a8e2fc17f-2557282.png","https://editor.torn.com/36ea8a1a-7bbf-4e4e-95b9-bd62939b3b57-2557282.png"]],
      [95,46,"Raisins: keep walking into one NPC until 4/4 hearts - Alex is here, George next door at 95,49. Others are tagged on the map",["https://editor.torn.com/5e59048e-7e50-48c0-bbe5-e8c9fd7bac6b-2557282.png","https://editor.torn.com/a8ec11f8-fb1b-48ee-adc3-d2912f7f0ed1-2557282.png"]],
      [128,89,"Ruby: the adventurer's guild gives you a pickaxe. Minecarts quick travel between the bus stop, mines and town",["https://editor.torn.com/793be1aa-61e0-4b78-a1e1-0042ea85cc54-2557282.png"]],
      [118,89,"The mines - hit rock piles until you get the ruby",["https://editor.torn.com/327b0f80-2c05-4c85-95ba-1a7a58ea5ef1-2557282.png"]],
      [91,66,"Community Centre (Santa's Grotto) - walk over each glyph: blue fish, pink raisins, red ruby, green holly, purple wood, yellow parsnip",["https://editor.torn.com/ebafc697-368f-45e8-afc4-0a8de555fbd7-2557282.png"]],
      [85,51,"Tell Duke and he gives you the snowglobe",["https://editor.torn.com/3a3185d3-a21e-4daa-ac15-5c786f29e631-2557282.webp"]],
    ] },
  ];
  const AUTHORS = {"16201437":"MonChoon","16202396":"CodeNameGarbo","16254408":"masheen","16254445":"Emerion","16254453":"AKSpray","16254804":"Raichu","16255086":"CyPrinZe","16310364":"Mungy","16310684":"Emerion","16310708":"_Oscar_","16310724":"Guarara","16373921":"MrOnion","16439037":"Gangster","16439219":"Cleansing-Flame","16439435":"Antril","16439440":"Dank_Demonic","16525696":"Calirin","16525755":"MVP","16525977":"Deadlyrose37129","16526269":"Deadlyrose37129","16526275":"bellybuttonfeti","16526406":"Deadlyrose37129","16526437":"Deadlyrose37129","16526458":"Deadlyrose37129","16526464":"Capiteinwar","16526466":"DukesLastSlap","16526469":"Deadlyrose37129","16526480":"Maureen","16526651":"Deadlyrose37129","16526686":"Deadlyrose37129","16528200":"Deadlyrose37129","16616842":"Penetration","16631093":"Penetration","16631767":"Kasto","16631776":"Shanira","16631782":"Potator","16631792":"Bunnyphobia","16631802":"LukeLindemann","16631867":"moch768","16631882":"ValorCreed","16631933":"Scarlet-Omerta","16632170":"FullMetalEthan","16632362":"black-","16632529":"TheBaddestDude","16632530":"Penetration","16632565":"Schebau","16632580":"Qfiffle","16632661":"Silencer805","16632787":"Kamasz","16633113":"Marcomaga"};

  /* ---- rules (tested in wingman-christmas.test.mjs) ---- */

  // Chest codes: three different digits, 1 to 9, four guesses.
  // Torn answers each digit with 2 (right place), 1 (in the code, wrong place) or 0 (not in the code).
  const GUESSES = 4;
  const CODES = [];
  for (let a = 1; a <= 9; a++) for (let b = 1; b <= 9; b++) for (let c = 1; c <= 9; c++) if (a !== b && b !== c && a !== c) CODES.push([a, b, c]);
  const check = (guess, code) => guess.map((d, i) => (code[i] === d ? 2 : code.includes(d) ? 1 : 0));
  const codesLeft = tries => CODES.filter(code => tries.every(t => check(t.guess, code).join() === t.check.join()));

  let scores; // scores[g][c] = answer to guess g when the code is c, as a number under 27
  function answers(g, left) {
    const groups = new Map();
    for (const c of left) {
      const s = scores[g][c];
      if (groups.has(s)) groups.get(s).push(c); else groups.set(s, [c]);
    }
    return groups;
  }
  // With two guesses to go, every different answer to the first one is one code you can still get.
  function winsInTwo(left) {
    if (left.length < 3) return left.length;
    let best = 0;
    for (const row of scores) {
      let seen = 0;
      let n = 0;
      for (const c of left) { const bit = 1 << row[c]; if (!(seen & bit)) { seen |= bit; n++; } }
      if (n > best) best = n;
      if (best === left.length) break;
    }
    return best;
  }

  // The guess that opens the chest most often in the guesses you have left. Null when the answers contradict each other.
  function nextGuess(tries, guessesLeft) {
    const codes = codesLeft(tries);
    if (codes.length === CODES.length) return [1, 5, 9]; // every first guess is equally good
    if (codes.length < 3 || guessesLeft < 2) return codes[0] || null;
    scores ||= CODES.map(g => CODES.map(c => { const [x, y, z] = check(g, c); return x * 9 + y * 3 + z; }));
    const left = codes.map(c => CODES.indexOf(c));
    const lookAhead = guessesLeft > 2 && left.length <= 130; // more codes than that only when a guess was missed, and would be slow on a phone
    let best;
    let top = -1;
    const tried = new Map();
    CODES.forEach((code, g) => {
      const groups = answers(g, left);
      let score = groups.size;
      if (lookAhead) {
        // Untried digits are interchangeable, so guesses that split the codes into the same sizes score the same (the test checks the total).
        const split = [...groups].map(([answer, codes]) => answer * 1000 + codes.length).sort().join();
        if (!tried.has(split)) { let wins = 0; for (const group of groups.values()) wins += winsInTwo(group); tried.set(split, wins); }
        score = tried.get(split);
      }
      if (left.includes(g)) score += 0.5; // same odds: prefer one that can be right now
      if (score > top) { top = score; best = code; }
    });
    return best;
  }

  const letters = w => w.toUpperCase().replace(/[^A-Z]/g, '').split('').sort().join('');
  const unscramble = jumbled => WORDS.filter(w => letters(w) === letters(jumbled));

  // guesses: [{ letter, positions }]
  function hangman(lengths, guesses) {
    const words = WORDS.filter(w => w.split(' ').map(p => p.length).join() === lengths.join()
      && guesses.every(g => [...w].filter(c => c === g.letter).length === g.positions.length && g.positions.every(p => w[p] === g.letter)));
    const used = guesses.map(g => g.letter);
    const count = {};
    for (const w of words) for (const c of new Set(w.replace(/ /g, ''))) if (!used.includes(c)) count[c] = (count[c] || 0) + 1;
    const best = Object.keys(count).sort((a, b) => count[b] - count[a]);
    return { words, best: (best.length ? best : [...'ETAOINSRHLDCUMFPGWYBVKXJQZ'].filter(c => !used.includes(c))).slice(0, 5) };
  }

  // Garland: tails[row][col] = { imageName, rotation }, ends = [{ position: [row, col], side }]. One tap turns a piece 90 degrees.
  // Returns the taps each piece needs, as { "row_col": taps }, or null when there is no solution.
  const STEP = { t: [-1, 0, 'b'], b: [1, 0, 't'], l: [0, -1, 'r'], r: [0, 1, 'l'] };
  const SIDES = { straight: ['lr', 'tb'], angle: ['rt', 'rb', 'lb', 'lt'], cross: ['lrtb'] };
  function garland({ tails, ends }) {
    const at = (r, c) => (tails[r] && tails[r][c]) || null;
    const end = {};
    for (const e of ends) end[e.position.join('_')] = e.side;
    const cells = tails.flatMap((row, r) => row.map((cell, c) => [r, c, cell])).filter(x => x[2]);
    const placed = {};
    const taps = {};
    const fits = (r, c, sides) => (!end[`${r}_${c}`] || sides.includes(end[`${r}_${c}`])) && Object.entries(STEP).every(([side, [dr, dc, back]]) => {
      const open = sides.includes(side);
      if (!at(r + dr, c + dc)) return !open || end[`${r}_${c}`] === side;
      const next = placed[`${r + dr}_${c + dc}`];
      return !next || next.includes(back) === open;
    });
    function place(i) {
      if (i === cells.length) return true;
      const [r, c, cell] = cells[i];
      const turns = SIDES[Object.keys(SIDES).find(k => cell.imageName.includes(k))];
      if (!turns) return false; // a piece this script doesn't know
      const now = Math.round((cell.rotation || 0) / 90);
      for (let n = 0; n < turns.length; n++) { // fewest taps first
        const sides = turns[(now + n) % turns.length];
        if (!fits(r, c, sides)) continue;
        placed[`${r}_${c}`] = sides;
        taps[`${r}_${c}`] = n;
        if (place(i + 1)) return true;
      }
      delete placed[`${r}_${c}`];
      return false;
    }
    return place(0) ? taps : null;
  }

  const plain = s => s.toLowerCase().replace(/[^a-z0-9]/g, '');
  const guideFor = map => GLOBES.find(g => g.s.length && [g.m, ...g.alt].some(n => plain(map) === plain(n)));
  const apart = (a, x, y) => Math.max(Math.abs(a.x - x), Math.abs(a.y - y));

  // The step you are on after walking to pos. Standing next to a step's spot finishes it, and a shortcut skips ahead.
  function stepAfter(guide, step, pos) {
    const hold = guide.hold || [];
    if (hold.includes(step)) return step;
    const last = guide.s.length - 1;
    for (let i = step; i <= last; i++) {
      if (i > step && (guide.strict || hold.includes(i))) break;
      const [x, y] = guide.s[i];
      if (x !== null && apart(pos, x, y) <= 1) return Math.min(i + 1, last);
    }
    return step;
  }

  const MOVES = { u: [0, 1], d: [0, -1], l: [-1, 0], r: [1, 0] };
  function corners(turns, start) {
    if (typeof turns !== 'string') return turns || [];
    let [x, y] = [start.x, start.y];
    return turns.split(' ').map(m => { const n = Number(m.slice(1)); x += MOVES[m[0]][0] * n; y += MOVES[m[0]][1] * n; return [x, y]; });
  }
  // How many corners are behind you. Cutting to a later one counts.
  function passed(points, done, pos) {
    for (let i = done; i < points.length; i++) if (apart(pos, points[i][0], points[i][1]) <= (points[i][2] || 0)) done = i + 1;
    return done;
  }

  // Lower rank is listed first.
  function kindOf(url) {
    const has = s => url.includes(s);
    if (has('/combinationChest/')) return { kind: 'combo', name: 'Combination chest', rank: 1 };
    if (has('/chests/')) {
      if (has('1.gif')) return { kind: 'gold', name: 'Gold chest', rank: 0 };
      if (has('2.gif')) return { kind: 'silver', name: 'Silver chest', rank: 2 };
      return has('3.gif') ? { kind: 'bronze', name: 'Bronze chest', rank: 3 } : { kind: 'bronze', name: 'Chest', rank: 3 };
    }
    if (has('/keys/')) return { kind: 'key', name: has('gold') ? 'Gold key' : has('silver') ? 'Silver key' : has('bronze') ? 'Bronze key' : 'Key', rank: 4 };
    return { kind: 'gift', name: 'Gift', rank: 5 };
  }

  // Torn counts y upward. You can walk diagonally, so the longer side is the number of steps.
  function wayTo(from, to) {
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const text = [dy && `${Math.abs(dy)} ${dy > 0 ? 'up' : 'down'}`, dx && `${Math.abs(dx)} ${dx > 0 ? 'right' : 'left'}`].filter(Boolean).join(', ');
    return { steps: Math.max(Math.abs(dx), Math.abs(dy)), text: text || 'here' };
  }

  // What the big arrow points at: what you tapped, a maze you are in, the closest thing you can use, the globe step, a chest from earlier.
  function goalOf(list, follow) {
    const open = list.filter(i => !i.locked && i.way.steps > 0);
    const globe = open.find(i => i.id === 'globe');
    return list.find(i => i.id === follow) || (globe && globe.maze && globe) || open.find(i => !i.seen && i !== globe) || globe || open[0] || null;
  }
  // Clockwise turn of an up arrow, to the nearest of the 8 ways you can walk.
  const turnOf = (from, to) => Math.round(Math.atan2(to.x - from.x, to.y - from.y) * 4 / Math.PI) * 45;

  if (typeof document === 'undefined') { module.exports = { goalOf, turnOf, WORDS, CODES, GLOBES, check, codesLeft, nextGuess, unscramble, hangman, garland, kindOf, wayTo, guideFor, stepAfter, corners, passed }; return; }
  if (window.wingmanChristmas) return;
  window.wingmanChristmas = true;

  /* ---- saved on this device ---- */

  const HIGHLIGHTS = { gift: ['Gifts', '#e4e461'], gold: ['Gold chests', '#ffb627'], silver: ['Silver chests', '#e8eef2'], bronze: ['Bronze chests', '#d98a4e'], combo: ['Combination chests', '#c79bff'], key: ['Keys', '#6fe0ff'], santa: ['Santa', '#ff6200'], npc: ['Other characters', '#ff4d4d'] };
  const HELPERS = { word: 'Word Fixer: show the answer', hangman: 'Hangman: show words and best letters', garland: 'Garland: mark the pieces to turn', typo: 'Typocalypse: show the words in large print', wreath: 'Christmas Wreath: hide the wreath', snowball: 'Snowball Shooter: hide Santa', claws: 'Santa Claws: hide the wrong pictures' };

  const load = (key, fallback) => { try { return JSON.parse(localStorage.getItem(key)) || fallback; } catch { return fallback; } };
  const keep = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* storage full: keep playing */ } };
  const saved = load('wmct-settings', {});
  const isOn = key => saved[key] !== false; // everything is on unless you turn it off…
  const isBig = () => saved.big === true; // …except the bigger map and the sound
  // Finds as { item id: count }. Starts from what Christmas Town Helper + already counted.
  const finds = load('wmct-finds', null) || load('ctHelperFound', { items: {} }).items || {};

  const got = load('wmct-globes', {}); // { globe: true }
  const steps = load('wmct-steps', {}); // { globe: step you are on }
  const ticks = load('wmct-ticks', {}); // { globe: { item: true } }
  // What you saw on each map: { map: { walked: ['x,y'], chests: { 'x,y': kind } } }
  const maps = load('wmct-maps', {});
  const here = () => (S.map ? maps[S.map] ||= { walked: [], chests: {} } : null);

  // One Torn day (UTC). dry = steps since your last find, and carries over.
  let day = load('wmct-day', {});
  function today() {
    const date = new Date().toISOString().slice(0, 10);
    if (day.date !== date) day = { date, steps: 0, dry: day.dry || 0, finds: {}, won: [] };
    return day;
  }

  let saving;
  function keepSoon() { // you walk several steps a second, so write at most every 3 seconds
    saving ||= setTimeout(keepNow, 3000);
  }
  function keepNow() {
    clearTimeout(saving);
    saving = null;
    keep('wmct-maps', maps);
    keep('wmct-day', today());
  }

  /* ---- what Torn sends the page ---- */

  const S = { pos: null, map: '', arrived: '', items: [], keys: [], bonus: null, game: null, playing: '', chest: null, seen: new Set() };

  function addPrizes(prizes) {
    for (const p of Array.isArray(prizes) ? prizes : []) if (p.category === 'tornItems') addFind(p.type, p.quantity);
  }
  function addFind(id, n) {
    for (const list of [finds, today().finds]) list[id] = (list[id] || 0) + (Number(n) || 1);
    day.dry = 0;
    keep('wmct-finds', finds);
    keepSoon();
  }

  function onMap(m, moved) {
    S.game = null;
    S.playing = '';
    const p = m.position || (m.myUser && m.myUser.position);
    if (p) {
      const next = { x: Number(p.x), y: Number(p.y) };
      if (moved && S.pos && (S.pos.x !== next.x || S.pos.y !== next.y)) { today().steps++; day.dry++; }
      S.pos = next;
    }
    if (Array.isArray(m.items)) {
      S.items = m.items.filter(i => i.position && i.image).map(i => ({ ...kindOf(i.image.url), x: Number(i.position.x), y: Number(i.position.y) }));
      const now = new Set(S.items.map(i => `${i.kind}${i.x},${i.y}`));
      if ([...now].some(k => !S.seen.has(k))) beep();
      S.seen = now;
    }
    if (Array.isArray(m.inventory)) {
      const sum = type => m.inventory.filter(i => i.category === 'ornaments' && i.modifierType === type).reduce((n, i) => n + Number(i.modifier), 0);
      S.bonus = { spawn: sum('itemSpawn'), speed: sum('speed') };
      S.keys = ['gold', 'silver', 'bronze'].filter(k => m.inventory.some(i => /key/i.test(i.category || '') && JSON.stringify(i).toLowerCase().includes(k)));
    }
    for (const e of [m.trigger, m.cellEvent]) {
      const globe = e && /received (?:the|an?) ([a-z' -]+?) snow ?globe/i.exec(e.message || '');
      const guide = globe && (GLOBES.find(g => plain(g.o) === plain(globe[1])) || guideFor(S.map));
      if (guide) { got[guide.o] = true; keep('wmct-globes', got); }
    }
    const t = m.trigger;
    const found = t && t.item && /you find/i.test(t.message || '') && t.item.image && t.item.image.url.match(/\/images\/items\/(\d+)\//);
    if (found) addFind(found[1], t.item.quantity);
    if (m.cellEvent) {
      addPrizes(m.cellEvent.prizes);
      if (m.cellEvent.type === 'gameCombinationChest') openChest();
    }
  }

  // A chest keeps its tries while you stand on it, also when you close and reopen it.
  function openChest(used) {
    const where = S.pos ? `${S.pos.x},${S.pos.y}` : '';
    if (!S.chest || S.chest.where !== where || S.chest.done || (used === 0 && S.chest.tries.length)) S.chest = { where, tries: [], used: 0, done: false };
    if (used > S.chest.used) S.chest.used = used;
    S.game = { type: 'chest' };
  }

  function onChest(body, d) {
    if (body.action === 'start') { openChest(Number(d.attempt) || 0); return; }
    const guess = body.result && body.result.combination;
    if (!Array.isArray(guess)) return;
    if (!S.game || S.game.type !== 'chest') openChest();
    const marks = d.success === true ? [2, 2, 2] : d.check;
    if (Array.isArray(marks) && marks.length === 3) S.chest.tries.push({ guess: guess.map(Number), check: marks.map(Number) });
    S.chest.used = Number(d.attempt) || S.chest.used + 1;
    S.chest.done = d.success === true;
  }

  const TYPES = { gameWordFixer: 'word', gameHangman: 'hangman', gameGarlandAssemble: 'garland', gameTypocalypse: 'typo' };
  function onGame(body, d) {
    addPrizes(d.prizes);
    if (S.playing && ((d.prizes && d.prizes.length) || /^congrat/i.test(d.message || ''))) {
      today().won.push(S.playing);
      S.playing = '';
      keepSoon();
    }
    if (!body) return;
    if (body.gameType === 'gameCombinationChest') { onChest(body, d); return; }
    if (body.action === 'start') {
      S.playing = body.gameType;
      const type = TYPES[body.gameType];
      S.game = type && isOn(type) ? { type } : null;
      if (type === 'hangman' && S.game) Object.assign(S.game, { lengths: [].concat(d.progress.words).map(Number), guesses: [] });
      if (type === 'garland' && S.game) S.game.taps = garland(d.tails ? d : d.progress);
    }
    const g = S.game;
    if (!g) return;
    if (g.type === 'word' && d.progress && d.progress.word) g.word = d.progress.word;
    if (g.type === 'hangman' && body.result && body.result.character) g.guesses.push({ letter: body.result.character.toUpperCase(), positions: d.positions || [] });
    if (d.finished || d.mistakes >= 6 || /^congrat/i.test(d.message || '')) S.game = null;
  }

  function handle(url, sent, d) {
    let body = null;
    try { body = JSON.parse(sent); } catch { /* not a game request */ }
    if (d.mapData) onMap(d.mapData, url.includes('q=move'));
    else if (url.includes('q=miniGameAction')) onGame(body, d);
    else if (url.includes('q=openChest')) addPrizes(d.prizes);
    render();
  }

  // Look at a copy of each answer. The page gets its own untouched, and an error here never reaches it.
  const pageFetch = window.fetch;
  window.fetch = function (input, init) {
    const answer = pageFetch.apply(window, arguments);
    const url = String((input && input.url) || input);
    if (url.includes('christmas_town.php')) {
      answer.then(r => r.clone().json()).then(d => handle(url, init && init.body, d)).catch(err => console.warn('Wingman Christmas Town:', err));
    }
    return answer;
  };

  let audio;
  function beep() {
    if (saved.sound !== true) return;
    try {
      audio ||= new AudioContext();
      const o = audio.createOscillator();
      const g = audio.createGain();
      g.gain.value = 0.08;
      o.frequency.value = 880;
      o.connect(g).connect(audio.destination);
      o.start();
      o.stop(audio.currentTime + 0.12);
    } catch { /* sound is blocked until you tap the page */ }
  }

  async function torn(path) {
    if (typeof window.PDA_httpGet !== 'function') throw new Error('Names and prices need Torn PDA');
    const d = JSON.parse((await Promise.race([
      window.PDA_httpGet(`https://api.torn.com/v2/${path}?key=${PDA_KEY}&comment=Wingman`),
      new Promise((_, rej) => setTimeout(() => rej(new Error('No answer in 15 seconds')), 15000)),
    ])).responseText);
    if (d.error) throw new Error(`Torn: ${d.error.error}`);
    return d;
  }

  /* ---- page ---- */

  function el(tag, cls, ...kids) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    e.append(...kids);
    return e;
  }
  function button(text, onclick, cls) {
    const b = el('button', cls, text);
    b.type = 'button';
    b.addEventListener('click', onclick);
    return b;
  }
  const money = n => '$' + Math.round(n).toLocaleString('en-US');

  const near = el('div', 'wmct-near');
  const guideBox = el('div', 'wmct-guide');
  const canvas = el('canvas', '');
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', 'Mini map: where you walked and what is around you');
  const go = el('div', 'wmct-go');
  const live = el('div', 'wmct-live', canvas, el('div', 'wmct-side', near, guideBox));
  const box = el('div', 'wmct-box');
  box.setAttribute('role', 'status');
  const bar = el('div', '', el('div', 'wmct-tabs',
    button('Globes', () => show('Snow globes', globes())),
    button('Today', showFinds),
    button('Chest', () => { if (S.game && S.game.type === 'chest') S.game = null; else openChest(); render(); }),
    button('Settings', () => show('Settings', settings()))), live, go, box);
  bar.id = 'wmct';

  const dialog = el('dialog');
  dialog.id = 'wmct-dialog';
  dialog.setAttribute('aria-labelledby', 'wmct-title');
  const title = el('b');
  title.id = 'wmct-title';
  const content = el('div', 'wmct-content');
  dialog.append(title, content, button('Close', () => dialog.close(), 'wmct-main'));
  function show(name, nodes) {
    title.textContent = name;
    content.replaceChildren(...nodes);
    if (!dialog.open) dialog.showModal();
    content.scrollTop = 0;
  }

  const MARKS = [['no', 'not in the code'], ['maybe', 'wrong place'], ['yes', 'right place']];
  function digits(guess, marks) {
    return el('span', 'wmct-digits', ...guess.map((d, i) => {
      const e = el('b', marks ? `wmct-${MARKS[marks[i]][0]}` : '', String(d));
      if (marks) e.setAttribute('aria-label', `${d}, ${MARKS[marks[i]][1]}`);
      return e;
    }));
  }

  function chestBox() {
    const { tries, used, done } = S.chest;
    const out = [el('h4', '', 'Chest code')];
    const left = GUESSES - Math.max(used, tries.length);
    const codes = codesLeft(tries);
    if (done) out.push(el('p', '', 'Chest opened.'));
    else if (left < 1) out.push(el('p', '', codes.length === 1 ? `No guesses left. The code was ${codes[0].join(' ')}.` : 'No guesses left.'));
    else if (!codes.length) out.push(el('p', 'wmct-warn', "These colors don't fit any code. Tap Start over and check them."));
    else {
      out.push(el('p', '', codes.length === 1 ? 'The code is' : `Guess ${GUESSES - left + 1} of ${GUESSES}. Set the wheels to`), digits(nextGuess(tries, left)));
      if (codes.length > 1) out.push(el('p', '', `${codes.length} codes are still possible.`));
      if (used > tries.length) out.push(el('p', 'wmct-warn', `${used - tries.length} earlier ${used - tries.length === 1 ? 'guess is' : 'guesses are'} missing. Add ${used - tries.length === 1 ? 'it' : 'them'} below for a better answer.`));
    }
    if (tries.length) out.push(el('div', 'wmct-tries', ...tries.map(t => digits(t.guess, t.check))));
    if (!done) out.push(byHand());
    return out;
  }

  // Guesses are read from the page. This is for the ones made before the script loaded.
  function byHand() {
    const input = el('input');
    input.inputMode = 'numeric';
    input.maxLength = 3;
    input.placeholder = '159';
    input.setAttribute('aria-label', 'The three digits you tried');
    const marks = [0, 0, 0];
    const colors = marks.map((_, i) => {
      const paint = () => { b.className = `wmct-${MARKS[marks[i]][0]}`; b.textContent = ['Red', 'Orange', 'Green'][marks[i]]; b.setAttribute('aria-label', `Digit ${i + 1}: ${b.textContent}, ${MARKS[marks[i]][1]}. Tap to change`); };
      const b = button('', () => { marks[i] = (marks[i] + 1) % 3; paint(); });
      paint();
      return b;
    });
    const note = el('p', 'wmct-warn');
    const add = button('Add guess', () => {
      if (!/^[1-9]{3}$/.test(input.value)) { note.textContent = 'Enter three digits from 1 to 9.'; return; }
      S.chest.tries.push({ guess: [...input.value].map(Number), check: marks });
      S.chest.used = Math.max(S.chest.used, S.chest.tries.length);
      render();
    }, 'wmct-main');
    const reset = button('Start over', () => { S.chest = null; openChest(); render(); });
    return el('details', '', el('summary', '', 'Enter a guess by hand'), el('div', 'wmct-hand', input, ...colors), el('div', 'wmct-hand', add, reset), note);
  }

  function gameBox() {
    const g = S.game;
    if (!g) return [];
    if (g.type === 'chest') return chestBox();
    if (g.type === 'word') {
      const found = unscramble(g.word || '');
      return [el('h4', '', 'Word Fixer'), found.length ? el('p', 'wmct-answer', found.join(' or ')) : el('p', '', `No match for ${g.word || 'this word'} in the word list.`)];
    }
    if (g.type === 'hangman') {
      const { words, best } = hangman(g.lengths, g.guesses);
      return [el('h4', '', 'Hangman'), el('p', '', 'Best letters'), el('p', 'wmct-answer', best.join('  ')),
        el('p', '', words.length ? `Possible: ${words.slice(0, 20).join(', ')}${words.length > 20 ? ` and ${words.length - 20} more` : ''}` : 'No word in the list fits, so these are the most common letters.')];
    }
    if (g.type === 'garland') {
      if (!g.taps) return [el('h4', '', 'Garland'), el('p', 'wmct-warn', 'No solution found for this one.')];
      const n = Object.values(g.taps).reduce((a, b) => a + b, 0);
      return [el('h4', '', 'Garland'), el('p', '', n ? `Tap each yellow piece as many times as its number. ${n} ${n === 1 ? 'tap' : 'taps'} to go. Tap slowly.` : 'Every piece is in place.')];
    }
    return [el('h4', '', 'Typocalypse'), el('p', 'wmct-answer', (g.words || []).join('  '))];
  }

  let follow = ''; // id of the thing you tapped
  function around() {
    if (!S.pos) return [];
    // Chests you passed earlier: combination chests always, the others when you hold their key.
    const spots = Object.entries((here() || { chests: {} }).chests).map(([at, kind]) => ({ kind, x: Number(at.split(',')[0]), y: Number(at.split(',')[1]) }))
      .filter(c => (c.kind === 'combo' || S.keys.includes(c.kind)) && !S.items.some(i => i.x === c.x && i.y === c.y))
      .map(c => ({ ...c, name: `${c.kind === 'combo' ? 'Combination' : c.kind[0].toUpperCase() + c.kind.slice(1)} chest seen earlier`, seen: true }));
    const items = S.items.map(i => ({ ...i, locked: ['gold', 'silver', 'bronze'].includes(i.kind) && !S.keys.includes(i.kind) }));
    const list = [...items, ...spots].map(i => ({ ...i, id: `${i.x},${i.y}`, color: colorOf(i.kind) }));
    const g = active();
    const points = g ? ahead(g) : [];
    if (points.length) list.push({ id: 'globe', name: `${g.o} globe`, x: points[0][0], y: points[0][1], points, maze: route.points.length > route.done, seen: true, color: '#ff4fd8' });
    // In sight first, then closest first. Chests you have no key for go last.
    return list.map(i => ({ ...i, way: wayTo(S.pos, i) }))
      .sort((a, b) => Boolean(a.locked) - Boolean(b.locked) || Boolean(a.seen) - Boolean(b.seen) || a.way.steps - b.way.steps || a.rank - b.rank);
  }

  function nearby(list, goal) {
    if (!list.length) return [el('span', '', 'Nothing nearby')];
    return list.map(i => {
      const b = button('', () => { follow = follow === i.id ? '' : i.id; render(); });
      b.append(el('b', '', i.name), ` ${i.way.text}`);
      b.style.borderColor = i.color;
      b.setAttribute('aria-pressed', i === goal);
      return b;
    });
  }

  function goNodes(goal) {
    if (!goal) return [el('p', '', 'Nothing in sight. Black parts of the mini map are places you have not looked yet.')];
    const arrow = el('i', '', goal.way.steps ? '↑' : '●');
    arrow.setAttribute('aria-hidden', 'true');
    arrow.style.color = goal.color;
    if (goal.way.steps) arrow.style.transform = `rotate(${turnOf(S.pos, goal)}deg)`;
    return [arrow, el('div', '', el('b', '', goal.way.steps ? goal.way.text : 'You are there'), el('span', '', goal.name))];
  }

  function render() {
    const list = around();
    const goal = goalOf(list, follow);
    near.replaceChildren(...nearby(list, goal));
    go.replaceChildren(...goNodes(goal));
    go.hidden = Boolean(S.game);
    box.replaceChildren(...gameBox());
    live.hidden = Boolean(S.game); // leave the room to the game
    renderGuide();
    drawMap(goal);
    paint();
  }

  const active = () => { const g = S.map && isOn('guide') && guideFor(S.map); return g && !got[g.o] ? g : null; };

  const stepOf = g => Math.min(steps[g.o] || 0, g.s.length - 1);

  // Corners of the step you are on: { key, points, done }.
  let route = {};
  function routeOf(g) {
    const key = `${g.o}${stepOf(g)}`;
    const turns = g.s[stepOf(g)][4];
    if (route.key !== key) route = { key, points: typeof turns === 'string' ? [] : corners(turns), done: 0 };
    if (S.pos) route.done = passed(route.points, route.done, S.pos);
    return route;
  }
  // Where to walk next: the corners still ahead, then the step's own spot.
  function ahead(g) {
    const { points, done } = routeOf(g);
    const [x, y] = g.s[stepOf(g)];
    return [...points.slice(done), ...(x === null ? [] : [[x, y]])];
  }

  let guideKey = '';
  function renderGuide() {
    const g = active();
    const n = g ? stepOf(g) : 0;
    const key = g ? `${g.o}${n}${JSON.stringify(ticks[g.o] || {})}` : '';
    if (key !== guideKey) { // keep your scroll position while the step stays the same
      guideKey = key;
      guideBox.replaceChildren(...(g ? guideNodes(g, n) : []));
      guideBox.scrollTop = 0;
    }
    if (!g) return;
    const [to] = ahead(g);
    const left = route.points.length - route.done;
    guideBox.querySelector('.wmct-way').textContent = !to || !S.pos ? '' : `${wayTo(S.pos, { x: to[0], y: to[1] }).text} (to ${to[0]}, ${to[1]}${left > 0 ? `, ${left} ${left === 1 ? 'turn' : 'turns'} left` : ''})`;
  }

  function guideNodes(g, n) {
    const go = to => { steps[g.o] = Math.max(0, Math.min(to, g.s.length - 1)); keep('wmct-steps', steps); render(); };
    const last = n === g.s.length - 1;
    const next = last ? button('Got the globe', () => { got[g.o] = true; keep('wmct-globes', got); render(); }, 'wmct-main') : button('Next', () => go(n + 1), 'wmct-main');
    const back = button('Back', () => go(n - 1));
    back.disabled = n === 0;
    const out = [el('b', '', `${g.o} globe: ${n + 1} of ${g.s.length}`), el('p', 'wmct-way'), el('p', '', g.s[n][2]), ...pictures(g.s[n])];
    if (typeof g.s[n][4] === 'string') out.push(button('Start path here', () => { if (S.pos) { route = { key: `${g.o}${n}`, points: corners(g.s[n][4], S.pos), done: 0 }; render(); } }));
    out.push(el('div', 'wmct-hand', back, next));
    if (g.items) {
      out.push(el('div', 'wmct-items', ...g.items.map(([name]) => {
        const on = Boolean((ticks[g.o] || {})[name]);
        const b = button(`${on ? '✓ ' : ''}${name}`, () => { (ticks[g.o] ||= {})[name] = !on; keep('wmct-ticks', ticks); render(); });
        b.setAttribute('aria-pressed', on);
        return b;
      })));
    }
    if (g.warn) out.push(el('p', 'wmct-warn', g.warn));
    if (g.tips) out.push(el('details', '', el('summary', '', 'Tips'), ...g.tips.map(t => el('p', '', t))));
    return out;
  }

  function link(text, href, newTab) {
    const a = el('a', '', text);
    a.href = href;
    if (newTab) { a.target = '_blank'; a.rel = 'noopener'; }
    return a;
  }
  const pictures = step => (step[3] ? [el('div', 'wmct-links', ...step[3].map((url, i) => link(step[3].length > 1 ? `Picture ${i + 1}` : 'Picture', url, true)))] : []);

  // You are in the middle. Trail, things around you, chests from earlier, tags from the guide and a line to the next step.
  const TILE = 5;
  const SIGHT = 5; // tiles you can see each way
  function drawMap(goal) {
    canvas.hidden = !isOn('radar');
    if (canvas.hidden) return;
    const w = 132;
    const h = 164;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    const c = canvas.getContext('2d');
    c.scale(dpr, dpr);
    c.fillStyle = '#0d0c08';
    c.fillRect(0, 0, w, h);
    if (!S.pos) return;
    const me = [w / 2, h / 2];
    const xy = (x, y) => [me[0] + (x - S.pos.x) * TILE, me[1] - (y - S.pos.y) * TILE];
    const inside = ([x, y]) => x > 3 && y > 3 && x < w - 3 && y < h - 3;
    const dot = (at, r, color) => { c.fillStyle = color; c.beginPath(); c.arc(...at, r, 0, 7); c.fill(); };
    const map = here() || { walked: [], chests: {} };
    c.fillStyle = '#2b2a22'; // ground you have seen: SIGHT tiles each way
    const wide = (SIGHT * 2 + 1) * TILE;
    for (const w of map.walked) { const [x, y] = xy(...w.split(',').map(Number)); c.fillRect(x - wide / 2, y - wide / 2, wide, wide); }
    c.fillStyle = '#6b654e';
    for (const w of map.walked) {
      const at = xy(...w.split(',').map(Number));
      if (inside(at)) c.fillRect(at[0] - TILE / 2, at[1] - TILE / 2, TILE, TILE);
    }
    if (goal) {
      const [first, ...rest] = (goal.points || [[goal.x, goal.y]]).map(([x, y]) => xy(x, y));
      const far = first.map((v, i) => v - me[i]);
      const cut = Math.min(1, ...far.map((v, i) => (me[i] - 7) / Math.max(1, Math.abs(v)))); // stop at the edge when it is far
      const end = me.map((v, i) => v + far[i] * cut);
      c.strokeStyle = goal.color;
      c.lineWidth = 2;
      c.beginPath();
      c.moveTo(...me);
      c.lineTo(...end);
      if (cut === 1) for (const at of rest) c.lineTo(...at);
      c.stroke();
      dot(end, 4, goal.color);
    }
    const g = active();
    if (g) {
      c.font = '10px Arial,sans-serif';
      c.textAlign = 'center';
      for (const [mx, my, who, what, kind] of g.marks || []) {
        if (mx === null) continue;
        const at = xy(mx, my);
        if (!inside(at)) continue;
        dot(at, 2.5, kind === 'bad' ? '#ff4d4d' : '#ffffff');
        c.fillText(`${who} ${what}`.trim(), at[0], at[1] - 5);
      }
    }
    for (const [at, kind] of Object.entries(map.chests)) { const p = xy(...at.split(',').map(Number)); if (inside(p)) dot(p, 3, colorOf(kind)); }
    for (const i of S.items) { const p = xy(i.x, i.y); if (inside(p)) dot(p, 4, colorOf(i.kind)); }
    dot(me, 4, '#fff');
    dot(me, 2.5, '#1565c0');
  }

  // Map name and coordinates stand together in the page header. Null while a mini-game is there.
  function header() {
    const span = document.querySelector('[class^="position___"], [class*=" position___"]');
    const at = span && span.textContent.match(/(-?\d+)\s*,\s*(-?\d+)/);
    if (!at) return null;
    let name = '';
    for (let e = span.parentElement, i = 0; e && i < 4 && e.id !== 'christmastownroot' && !name; e = e.parentElement, i++) name = e.textContent.replace(span.textContent, '').replace(/\s+/g, ' ').trim();
    return name && name.length < 60 && !GAME_TITLE.test(name) ? { name, x: Number(at[1]), y: Number(at[2]) } : null;
  }

  // Runs once for each tile you stand on. The header has to agree with Torn's answer first, or a new map would get the old map's name.
  function arrive() {
    const h = header();
    if (!h) return false;
    S.pos ||= { x: h.x, y: h.y };
    const key = `${h.name} ${h.x},${h.y}`;
    if (h.x !== S.pos.x || h.y !== S.pos.y || key === S.arrived) return false;
    S.arrived = key;
    if (S.map !== h.name || follow === `${h.x},${h.y}`) follow = '';
    S.map = h.name;
    const map = here();
    const at = `${h.x},${h.y}`;
    if (!map.walked.includes(at)) map.walked.push(at);
    if (map.walked.length > 4000) map.walked.shift(); // shortcut: forgets the oldest tiles, raise it if big maps lose their trail
    for (const c of Object.keys(map.chests)) if (apart(S.pos, ...c.split(',').map(Number)) <= SIGHT) delete map.chests[c]; // in view: only the ones still there come back
    for (const i of S.items) if (i.rank < 4) map.chests[`${i.x},${i.y}`] = i.kind;
    keepSoon();
    const g = active();
    if (g) {
      const n = stepOf(g);
      const way = routeOf(g);
      const now = way.points.length - way.done > 1 ? n : stepAfter(g, n, S.pos); // finish the corners first
      if (now !== n) { steps[g.o] = now; keep('wmct-steps', steps); }
      for (const [name, places] of g.items || []) if (places.some(p => p[0] === h.x && p[1] === h.y)) { (ticks[g.o] ||= {})[name] = true; keep('wmct-ticks', ticks); }
    }
    return true;
  }

  /* ---- windows ---- */

  function globes() {
    const count = GLOBES.filter(g => got[g.o]).length;
    return [
      el('p', '', `${count} of ${GLOBES.length} found. Tick the ones you have. The guide for a map opens by itself when you are on it.`),
      ...[...GLOBES].sort((a, b) => Boolean(got[a.o]) - Boolean(got[b.o])).map(g => {
        const i = el('input');
        i.type = 'checkbox';
        i.checked = Boolean(got[g.o]);
        i.addEventListener('change', () => { got[g.o] = i.checked; keep('wmct-globes', got); render(); });
        const row = el('div', 'wmct-globe', el('label', '', i, el('span', '', el('b', '', g.o), ' ', g.gone ? '' : g.m)), el('p', '', g.h));
        for (const text of [g.warn, g.note]) if (text) row.append(el('small', '', text));
        if (g.s.length) {
          const restart = button('Start this guide over', () => { delete steps[g.o]; delete ticks[g.o]; delete got[g.o]; i.checked = false; keep('wmct-steps', steps); keep('wmct-ticks', ticks); keep('wmct-globes', got); restart.textContent = 'Back at step 1'; render(); });
          row.append(el('details', '', el('summary', '', `All ${g.s.length} steps`), el('ol', '', ...g.s.map(s => el('li', '', s[0] === null ? '' : el('b', '', `${s[0]}, ${s[1]}`), s[2], ...pictures(s)))), restart));
        }
        if (g.g.length) row.append(el('details', '', el('summary', '', 'Guides on the forum'), ...g.g.map(l => el('div', '', link(`${l.t}${AUTHORS[l.id] ? ` by ${AUTHORS[l.id]}` : ''}`, l.url || `https://www.torn.com/forums.php#/p=threads&f=61&t=${l.id}&b=0&a=0`, true)))));
        if (g.join) row.append(link('Go to this map', `/christmas_town.php?q=${g.q || 'joinToMapHUD'}&mapID=${g.join}`));
        return row;
      }),
      el('small', '', 'Steps collected by Pint-Shot-Riot from the guides of the players named above. If a guide helped, thank its author on the forum.'),
    ];
  }

  const info = {}; // item id: { name, price }, read once per visit
  async function showFinds() {
    const d = today();
    const ids = Object.keys(finds);
    const names = d.won.map(w => w.replace(/^game/, '').replace(/([a-z])([A-Z])/g, '$1 $2'));
    const top = [
      el('p', '', el('b', '', `${names.length} mini-${names.length === 1 ? 'game' : 'games'} won`), names.length ? `: ${names.join(', ')}` : ''),
      el('p', '', 'The Torn wiki says you can win 5 prize coupons a day.'),
      el('p', '', `${d.steps.toLocaleString('en-US')} steps, ${d.dry.toLocaleString('en-US')} since your last find.`),
    ];
    if (!ids.length) { show('Today', [...top, el('p', '', 'No finds yet. Items you find from now on are counted here.')]); return; }
    show('Today', [...top, el('p', '', 'Looking up prices…')]);
    let problem = '';
    try {
      const need = ids.filter(id => !info[id]);
      for (let i = 0; i < need.length; i += 50) {
        for (const x of (await torn(`torn/${need.slice(i, i + 50).join(',')}/items`)).items) info[x.id] = { name: x.name, price: (x.value && x.value.market_price) || 0 };
      }
    } catch (err) { problem = `${err.message}.`; }
    if (!dialog.open || title.textContent !== 'Today') return; // closed or switched while loading
    const rows = ids.map(id => ({ id, n: finds[id], ...(info[id] || { name: `Item ${id}`, price: 0 }) })).sort((a, b) => b.n * b.price - a.n * a.price);
    const table = el('table', '', ...rows.map(r => {
      const img = el('img');
      img.src = `/images/items/${r.id}/medium.png`;
      img.alt = '';
      return el('tr', '', el('td', '', img), el('td', '', r.name), el('td', '', `×${r.n}`), el('td', '', r.price ? money(r.n * r.price) : 'No price'));
    }));
    const reset = button('Clear finds', () => {
      if (!reset.armed) { reset.armed = true; reset.textContent = 'Tap again to clear everything'; return; }
      for (const id of Object.keys(finds)) delete finds[id];
      day.finds = {};
      keep('wmct-finds', finds);
      showFinds();
    });
    const total = list => {
      const mine = rows.filter(r => list[r.id]);
      return `${money(mine.reduce((sum, r) => sum + list[r.id] * r.price, 0))} from ${mine.reduce((sum, r) => sum + list[r.id], 0)} items`;
    };
    show('Today', [
      ...top, el('h4', '', 'Found today'), el('p', 'wmct-answer', total(d.finds)),
      el('h4', '', 'Everything counted so far'), el('p', 'wmct-answer', total(finds)), el('p', '', "At Torn's market value."),
      ...(problem ? [el('p', 'wmct-warn', problem)] : []), table, reset,
    ]);
  }

  function settings() {
    const toggle = (key, label, on) => {
      const i = el('input');
      i.type = 'checkbox';
      i.checked = on;
      i.addEventListener('change', () => { saved[key] = i.checked; apply(); });
      return el('label', '', i, el('span', '', label));
    };
    const out = [el('h4', '', 'Map'), toggle('guide', 'Snow globe guide on its map', isOn('guide')), toggle('radar', 'Mini map', isOn('radar')), toggle('big', 'Bigger map', isBig()), toggle('sound', 'Beep when something new shows up', saved.sound === true), el('h4', '', 'Highlight')];
    for (const [key, [label]] of Object.entries(HIGHLIGHTS)) {
      const c = el('input');
      c.type = 'color';
      c.value = colorOf(key);
      c.setAttribute('aria-label', `Color for ${label}`);
      c.addEventListener('input', () => { saved[`${key}Color`] = c.value; apply(); });
      out.push(el('div', 'wmct-row', toggle(key, label, isOn(key)), c));
    }
    out.push(el('h4', '', 'Mini-games'), ...Object.entries(HELPERS).map(([key, label]) => toggle(key, label, isOn(key))));
    if (S.bonus) out.push(el('p', '', `Your ornaments: ${S.bonus.spawn}% item spawn, ${S.bonus.speed}% speed.`));
    return out;
  }
  const colorOf = key => (/^#[0-9a-f]{6}$/i.test(saved[`${key}Color`]) ? saved[`${key}Color`] : HIGHLIGHTS[key][1]);

  const look = el('style');
  function apply() {
    keep('wmct-settings', saved);
    look.textContent = Object.keys(HIGHLIGHTS).filter(isOn).map(k => `[data-wmct="${k}"]{--wmct:${colorOf(k)}}`).join('')
      + (isOn('wreath') ? "img[alt='christmas wreath']{display:none}" : '')
      + (isOn('snowball') ? "div[class^='moving-block'] img[alt^='santa']{display:none}" : '')
      + (isOn('claws') ? `${CLAWS}{display:none}` : '');
    render();
  }

  /* ---- marks on Torn's page ---- */

  const GAME_TITLE = /combination|wreath|gingerbread|hangman|present|santa claws|snowball|word fixer|garland|wheel|typocalypse|coupon|gift shop|status area/i;

  function paint() {
    const wrap = document.querySelector('#ct-wrap, .ct-wrap');
    if (wrap && !bar.isConnected) wrap.parentNode.insertBefore(bar, wrap);
    if (!wrap) bar.remove();
    if (arrive()) { render(); return; } // render() comes back here once

    for (const item of document.querySelectorAll('.items-layer .ct-item')) {
      const img = item.querySelector('img');
      if (img) item.dataset.wmct = kindOf(img.src).kind;
    }
    for (const npc of document.querySelectorAll('.ct-user.npc')) {
      const svg = npc.querySelector('svg');
      npc.dataset.wmct = svg && (svg.getAttribute('fill') || '').toUpperCase() === '#FA5B27' ? 'santa' : 'npc';
    }

    // The bigger map moves the message area, so go back to normal while a game or Santa is using it.
    const page = document.querySelector('.content-wrapper');
    const status = document.querySelector('.status-title');
    const busy = (status && GAME_TITLE.test(status.textContent)) || document.querySelector('[class*="santaMessageWrapper"]');
    if (page) page.classList.toggle('wmct-big', isBig() && !busy);

    const g = S.game;
    if (g && g.type === 'garland' && g.taps) {
      tiles((tile, key) => { if (g.taps[key]) tile.dataset.wmctTaps = g.taps[key]; else delete tile.dataset.wmctTaps; });
    } else for (const t of document.querySelectorAll('[data-wmct-taps]')) delete t.dataset.wmctTaps;
    if (g && g.type === 'typo') {
      const words = [...document.querySelectorAll("div[class^='game'] div[class^='board'] div[class^='gift']")].map(e => e.innerText.trim()).filter(Boolean).reverse();
      if (words.join() !== (g.words || []).join()) { g.words = words; box.replaceChildren(...gameBox()); }
    }
  }

  function tiles(fn) {
    document.querySelectorAll('div[class^="ctMiniGameWrapper"] div[class^="fixedSizeBoard"] div[class^="tileRow"]').forEach((row, r) => {
      [...row.children].filter(t => /^tile/.test(t.className)).forEach((tile, c) => fn(tile, `${r}_${c}`));
    });
  }

  // Count your own taps on the garland, so the numbers go down with you.
  document.addEventListener('click', e => {
    const g = S.game;
    if (!g || g.type !== 'garland' || !g.taps) return;
    tiles((tile, key) => { if (tile.contains(e.target) && g.taps[key] > 0) g.taps[key]--; });
    render();
  }, true);

  // Every panel folds: tap its title and only that line stays. The choice is kept. Same code in each script, since each one installs alone.
  function foldable(box, name, key) {
    if (!document.getElementById('wm-fold-css')) document.head.append(Object.assign(document.createElement('style'), { id: 'wm-fold-css', textContent: `
.wm-fold{flex:1!important;width:100%;min-width:max-content;min-height:44px!important;margin:0!important;padding:0!important;font:bold 16px/1.3 Arial,sans-serif!important;justify-content:flex-start!important;text-align:left!important;color:#ffb627!important;background:none!important;border:0!important;box-shadow:none!important;cursor:pointer}
.wm-fold::before{content:'\\25BE';display:inline-block;width:20px}
.wm-shut .wm-fold::before{content:'\\25B8'}
.wm-shut{padding-top:0!important;padding-bottom:0!important}
.wm-shut>:not(.wm-fold,:has(>.wm-fold)),.wm-shut>*>.wm-fold~*{display:none!important}` }));
    const title = Object.assign(document.createElement('button'), { type: 'button', className: 'wm-fold', textContent: name });
    const show = shut => { box.classList.toggle('wm-shut', shut); title.setAttribute('aria-expanded', String(!shut)); };
    title.onclick = () => {
      const shut = !box.classList.contains('wm-shut');
      try { localStorage.setItem(`wmfold:${key}`, shut ? '1' : ''); } catch { /* private mode: folds for now only */ }
      show(shut);
    };
    let shut = false;
    try { shut = localStorage.getItem(`wmfold:${key}`) === '1'; } catch { /* starts open */ }
    show(shut);
    return title;
  }
  const style = el('style');
  style.textContent = `
#wmct,#wmct-dialog{box-sizing:border-box;font:14px/1.4 Arial,sans-serif;color:#ede7d3;background:#17160f;border:1px solid #2d2b22;border-radius:6px}
#wmct{clear:both;margin:0 0 8px;padding:6px}
#wmct *,#wmct-dialog *{box-sizing:border-box}
#wmct button,#wmct-dialog button{min-height:44px;padding:0 10px;font:bold 13px/1.2 Arial,sans-serif;color:#ffb627;background:#2d2b22;border:0;border-radius:4px;cursor:pointer}
#wmct :focus-visible,#wmct-dialog :focus-visible{outline:2px solid #fff;outline-offset:2px}
#wmct button.wmct-main,#wmct-dialog button.wmct-main{color:#17160f;background:#ffb627}
#wmct .wmct-tabs{display:flex;gap:6px}
#wmct .wmct-tabs button{flex:1 1 auto;padding:0 4px}
#wmct .wmct-live{display:flex;gap:6px;height:164px;margin-top:6px}
#wmct .wmct-live[hidden]{display:none}
#wmct canvas{flex:none;width:132px;height:164px;border-radius:4px}
#wmct canvas[hidden]{display:none}
#wmct .wmct-side{display:flex;flex:1;flex-direction:column;gap:6px;min-width:0}
#wmct .wmct-near{display:flex;flex:none;gap:6px;overflow-x:auto;white-space:nowrap}
#wmct .wmct-near:has(+.wmct-guide:empty){flex:1;flex-wrap:wrap;align-content:flex-start;overflow:auto;white-space:normal}
#wmct .wmct-guide{flex:1;min-height:0;padding:6px 8px;overflow:auto;background:#22211a;border-radius:4px}
#wmct .wmct-guide:empty{display:none}
#wmct .wmct-guide b{color:#ffb627}
#wmct p.wmct-way{font-weight:bold;color:#fff}
#wmct .wmct-items{display:flex;flex-wrap:wrap;gap:6px}
#wmct button:disabled{color:#8a846f;cursor:default}
#wmct a{display:inline-block;padding:12px 0;color:#ffb627;text-decoration:underline}
#wmct .wmct-links{display:flex;flex-wrap:wrap;gap:0 18px}
#wmct .wmct-near button{flex:none;font-weight:normal;color:#ede7d3;background:#22211a;border-left:4px solid transparent}
#wmct .wmct-near button[aria-pressed=true]{background:#454233}
#wmct .wmct-near span{flex:none;padding:6px 10px;background:#22211a;border-left:3px solid transparent;border-radius:4px}
#wmct .wmct-go{display:flex;align-items:center;gap:14px;min-height:64px;margin-top:6px;padding:4px 14px;background:#22211a;border-radius:4px}
#wmct .wmct-go[hidden]{display:none}
#wmct .wmct-go i{flex:none;width:52px;font:bold 52px/52px Arial,sans-serif;text-align:center}
#wmct .wmct-go b{display:block;font-size:22px;line-height:1.2;color:#fff}
#wmct .wmct-go span{color:#c9c2ac}
#wmct .wmct-box:not(:empty){margin-top:6px;padding:10px;background:#22211a;border-radius:4px}
#wmct h4,#wmct-dialog h4{margin:0 0 4px;font-size:15px;color:#ffb627}
#wmct-dialog h4{margin-top:18px}
#wmct p,#wmct-dialog p{margin:4px 0;color:#c9c2ac}
#wmct p.wmct-answer,#wmct-dialog p.wmct-answer{font-size:22px;font-weight:bold;color:#fff;white-space:pre-wrap}
#wmct p.wmct-warn,#wmct-dialog p.wmct-warn{color:#ff8f75}
#wmct p:empty{display:none}
#wmct .wmct-digits{display:flex;gap:6px;margin:4px 0}
#wmct .wmct-digits b{width:44px;font-size:26px;line-height:44px;text-align:center;color:#fff;background:#3a382d;border-radius:4px}
#wmct .wmct-tries{display:flex;flex-wrap:wrap;gap:4px 16px;margin-top:8px}
#wmct .wmct-tries b{width:30px;font-size:16px;line-height:30px}
#wmct .wmct-digits b.wmct-no,#wmct button.wmct-no{color:#fff;background:#a8322a}
#wmct .wmct-digits b.wmct-maybe,#wmct button.wmct-maybe{color:#17160f;background:#f0962e}
#wmct .wmct-digits b.wmct-yes,#wmct button.wmct-yes{color:#fff;background:#27733c}
#wmct summary,#wmct-dialog summary{padding:12px 0;color:#ffb627;cursor:pointer}
#wmct .wmct-hand{display:flex;gap:6px;margin-bottom:6px}
#wmct .wmct-hand>*{flex:1 1 0;min-width:0}
#wmct .wmct-hand input{height:44px;padding:0 8px;font:bold 18px Arial,sans-serif;text-align:center;letter-spacing:4px;color:#fff;background:#17160f;border:1px solid #77725f;border-radius:4px}
#wmct-dialog{width:min(480px,calc(100vw - 24px));max-height:calc(100vh - 32px);margin:auto;padding:16px;overflow:auto}
#wmct-dialog::backdrop{background:rgba(0,0,0,.6)}
#wmct-title{font-size:18px}
#wmct-dialog .wmct-content{max-height:65vh;margin:6px 0 14px;overflow:auto}
#wmct-dialog>button{width:100%}
#wmct-dialog label{display:flex;flex:1;align-items:center;gap:10px;min-height:44px;cursor:pointer}
#wmct-dialog input[type=checkbox]{flex:none;width:22px;height:22px;margin:0 0 0 2px;accent-color:#ffb627}
#wmct-dialog input[type=color]{width:52px;height:40px;padding:2px;background:none;border:1px solid #77725f;border-radius:4px}
#wmct-dialog .wmct-row{display:flex;align-items:center}
#wmct-dialog .wmct-globe{padding:10px 0;border-top:1px solid #2d2b22}
#wmct-dialog .wmct-globe b{margin-right:8px;color:#fff}
#wmct-dialog small{display:block;font-size:12px;color:#c9c2ac}
#wmct-dialog ol{margin:0;padding-left:26px}
#wmct-dialog li{margin:6px 0;color:#ede7d3}
#wmct-dialog .wmct-links{display:flex;flex-wrap:wrap;gap:0 18px}
#wmct-dialog a{display:inline-block;padding:12px 0;color:#ffb627;text-decoration:underline}
#wmct-dialog table{width:100%;margin:10px 0;border-collapse:collapse;font-variant-numeric:tabular-nums}
#wmct-dialog td{padding:6px 8px 6px 0;color:#ede7d3;border-top:1px solid #2d2b22;vertical-align:middle}
#wmct-dialog td:last-child{padding-right:0;text-align:right}
#wmct-dialog td img{display:block;width:auto;height:30px}
.ct-user-wrap .user-map:before{display:none}
.items-layer .ct-item[data-wmct]::after,.ct-user.npc[data-wmct]::before{content:"";position:absolute;z-index:10;top:50%;left:50%;width:34px;height:34px;margin:-17px 0 0 -17px;box-sizing:border-box;border:4px solid var(--wmct,transparent);border-radius:50%;pointer-events:none;animation:wmct 1.6s ease-in-out infinite}
.ct-user.npc[data-wmct]{z-index:10}
.ct-user.npc[data-wmct]::before{top:15px;left:15px}
@keyframes wmct{50%{transform:scale(1.6);opacity:.5}}
@media (prefers-reduced-motion:reduce){.items-layer .ct-item[data-wmct]::after,.ct-user.npc[data-wmct]::before{animation:none}}
[data-wmct-taps]{position:relative;background-color:#ffe600!important}
[data-wmct-taps]::after{content:attr(data-wmct-taps);position:absolute;top:2px;left:2px;min-width:18px;font:bold 14px/18px Arial,sans-serif;text-align:center;color:#fff;background:#17160f;border-radius:9px;pointer-events:none}
.wmct-big #ct-wrap{display:flex!important;flex-direction:column!important}
@media (min-width:785px){.d .wmct-big #ct-wrap .user-map-container,.d .wmct-big #ct-wrap .map-overview{width:784px!important;height:600px!important}.d .wmct-big #ct-wrap .map-overview #world{top:135px!important;left:225px!important}}
@media (max-width:784px){.d .wmct-big #ct-wrap .user-map-container{width:100%!important}.d .wmct-big #ct-wrap .map-overview{width:384px!important;height:385px!important;top:-27px}.d .wmct-big #ct-wrap .map-overview #world{top:122px;left:122px;zoom:67%}}`;

  function start() {
    document.head.append(style, look);
    bar.firstChild.before(foldable(bar, 'Christmas Town', 'christmas'));
    document.body.append(dialog);
    apply();
    window.addEventListener('pagehide', keepNow);
    let waiting = false;
    new MutationObserver(() => {
      if (waiting) return;
      waiting = true;
      requestAnimationFrame(() => { waiting = false; paint(); });
    }).observe(document.body, { childList: true, subtree: true });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
