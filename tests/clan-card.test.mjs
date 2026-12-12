import test from 'node:test';
import assert from 'node:assert/strict';
import {clanBadgeUrl,clanBadgeHtml,clanIdentityHtml} from '../public/js/views/clanCard.js';
const url='https://api-assets.clashofclans.com/badges/valid.png';
test('badge fallback accepts only matching clan tags and valid asset URLs',()=>{
 const registered=[{tag:'#B',badgeUrls:{small:url}},{tag:'#A',badgeUrls:{large:url}}];
 assert.equal(clanBadgeUrl({tag:'#A',badgeUrls:{small:'https://invalid.example/badge'}},{registered}),url);
 assert.equal(clanBadgeUrl({tag:'#C'},{registered}),null);
 assert.equal(clanBadgeUrl({name:'A'},{registered}),null);
 assert.equal(clanBadgeUrl({tag:'#A',badgeUrls:{medium:url}},{registered}),url);
});
test('missing badges reserve the same size slot; round nav can keep explicit unknown marker',()=>{
 for(const variant of ['standard','compact','table','team','round','header']){
  assert.match(clanBadgeHtml({},{variant}),new RegExp('clan-badge-'+variant+' clan-card-placeholder'));
  assert.match(clanBadgeHtml({badgeUrls:{small:url}},{variant}),new RegExp('clan-badge-'+variant+'"'));
 }
 assert.equal(clanBadgeHtml({},{placeholder:false}),'');
});
test('identity uses shared layout, escaped name/subtitle, and existing caller link',()=>{
 const html=clanIdentityHtml({name:'<Clan>'},{variant:'team',href:'#/clans/A',subtitle:'<15>',className:'right'});
 assert.match(html,/class="team clan-card-identity right"/);
 assert.match(html,/href="#\/clans\/A"/);
 assert.match(html,/&lt;Clan&gt;/);
 assert.match(html,/&lt;15&gt;/);
 assert.doesNotMatch(clanIdentityHtml({name:'Clan'},{showBadge:false}),/clan-badge/);
});
