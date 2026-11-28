import {query,command} from '#lib/server/care/http.ts';
import {id} from '#lib/server/care/input.ts';
import {mealCorrections,correctMeal} from '#lib/server/care/meal-actual.ts';
export const GET=query(({params})=>mealCorrections(id(params.mealId)));
export const POST=command(({params},f,actor)=>correctMeal(id(params.mealId),f,actor),200,true);
