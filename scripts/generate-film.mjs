import { writeFile } from 'node:fs/promises';
import { FILM_RECIPES, generateCube } from '../src/film/recipes.ts';

for (const recipe of FILM_RECIPES) {
  await writeFile(
    new URL('../assets/film/' + recipe + '.cube', import.meta.url),
    generateCube(recipe),
  );
}
