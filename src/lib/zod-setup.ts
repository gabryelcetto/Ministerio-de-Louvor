/**
 * A CSP não libera `unsafe-eval`. Sem isto, o Zod testa `Function('')` ao criar cada esquema e o
 * navegador registra uma violação. Precisa ser o primeiro import do main.tsx.
 */
import { z } from 'zod';

z.config({ jitless: true });
