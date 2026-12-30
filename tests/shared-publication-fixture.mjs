import {randomUUID} from 'node:crypto';

// Historical publication data is still shared with institutional registration,
// portal responses and DISEC evidence. Prepare it in a proven disposable database
// instead of reviving the retired administrative HTTP builder.
export async function sharedPublicationFixture({target,root},definition,{audience='PUBLIC'}={}){
 target.inspect();
 const questionnaireId=randomUUID(),versionId=randomUUID();
 await root.query('BEGIN');
 try{
  await root.query('INSERT INTO captacao.questionnaire(id,title,created_by) VALUES($1,$2,\'lsnADMIN\')',[questionnaireId,definition.title]);
  await root.query("INSERT INTO captacao.version(id,questionnaire_id,number,definition,state,revision,published_at,created_by) VALUES($1,$2,1,$3,'PUBLISHED',3,now(),'lsnADMIN')",[versionId,questionnaireId,definition]);
  const publication=(await root.query("INSERT INTO captacao.publication(version_id,audience,created_by) VALUES($1,$2,'lsnADMIN') RETURNING id,slug",[versionId,audience])).rows[0];
  await root.query('COMMIT');
  return {...publication,questionnaireId,versionId};
 }catch(error){await root.query('ROLLBACK');throw error;}
}
