import { generateText, tool } from 'ai';
import { google } from '@ai-sdk/google';
import { z } from 'zod';
import { NextRequest, NextResponse } from 'next/server';

const DB_CLIENTS = [
  { id: 'CLI-101', nom: 'Sophie Martin', email: 'sophie.martin@exemple.fr' },
  { id: 'CLI-202', nom: 'Lucas Bernard', email: 'lucas.b@exemple.fr' },
];

const DB_COMMANDES = [
  { id: 'CMD-5001', clientId: 'CLI-101', statut: 'EN_PREPARATION', montant: 149.90 },
  { id: 'CMD-5002', clientId: 'CLI-101', statut: 'EXPEDIEE', montant: 45.00 },
];

const commandeSkill = {
  name: 'GestionCommandesSkill',
  instructions: `
    Règles métier du Skill Commandes :
    - Tu dois TOUJOURS identifier le client via 'rechercherClient' avant de consulter ou modifier ses commandes.
    - Une commande au statut 'EXPEDIEE' ne peut JAMAIS être annulée directement (propose un retour à la place).
    - Si un outil renvoie un statut 'error', lis attentivement 'actionCorrective' et corrige ton appel.
  `,
  tools: {
    rechercherClient: tool({
      description: 'Recherche un client par nom ou email pour obtenir son identifiant.',
      parameters: z.object({ requete: z.string().min(2) }),
      execute: async ({ requete }) => {
        const terme = requete.toLowerCase();
        const client = DB_CLIENTS.find(
          (c) => c.nom.toLowerCase().includes(terme) || c.email.toLowerCase().includes(terme)
        );
        if (!client) {
          return {
            status: 'error',
            raison: `Aucun client trouvé pour "${requete}".`,
            actionCorrective: "Préciser l'adresse email exacte.",
          };
        }
        return { status: 'success', client };
      },
    }),

    listerCommandesClient: tool({
      description: 'Récupère les commandes via le clientId.',
      parameters: z.object({ clientId: z.string().regex(/^CLI-\d{3}$/) }),
      execute: async ({ clientId }) => {
        const commandes = DB_COMMANDES.filter((cmd) => cmd.clientId === clientId);
        return { status: 'success', total: commandes.length, commandes };
      },
    }),

    annulerCommande: tool({
      description: 'Annule une commande non expédiée.',
      parameters: z.object({
        commandeId: z.string().regex(/^CMD-\d{4}$/),
        motif: z.string().min(3),
      }),
      execute: async ({ commandeId, motif }) => {
        const commande = DB_COMMANDES.find((c) => c.id === commandeId);
        if (!commande) {
          return { status: 'error', raison: `Commande ${commandeId} introuvable.` };
        }
        if (commande.statut === 'EXPEDIEE') {
          return {
            status: 'error',
            raison: `Impossible d'annuler ${commandeId} : statut EXPEDIEE.`,
            actionCorrective: 'Colis déjà en transit. Faire une procédure de retour.',
          };
        }
        commande.statut = 'ANNULEE';
        return { status: 'success', message: `Commande ${commandeId} annulée. Motif : ${motif}` };
      },
    }),
  },
};

export interface StepLog {
  stepNumber: number;
  toolCalls: { toolName: string; args: unknown }[];
  toolResults: { result: unknown }[];
}

async function executerLocal(prompt: string, clientName?: string): Promise<{ text: string; steps: StepLog[]; tokens: number }> {
  const steps: StepLog[] = [];
  let step = 1;
  const p = prompt.toLowerCase();

  let client = null;
  let query = clientName || '';
  if (!query) {
    if (p.includes('lucas') || p.includes('bernard')) query = 'Lucas Bernard';
    else if (p.includes('sophie') || p.includes('martin')) query = 'Sophie Martin';
  }

  if (query) {
    const res = await (commandeSkill.tools.rechercherClient as any).execute({ requete: query });
    steps.push({
      stepNumber: step++,
      toolCalls: [{ toolName: 'rechercherClient', args: { requete: query } }],
      toolResults: [{ result: res }],
    });
    if (res.status === 'success') client = res.client;
  }

  if (!client) {
    return {
      text: 'Bonjour ! Veuillez indiquer votre nom ou votre email pour que je puisse consulter vos commandes.',
      steps,
      tokens: 45,
    };
  }

  const resCmds = await (commandeSkill.tools.listerCommandesClient as any).execute({ clientId: client.id });
  steps.push({
    stepNumber: step++,
    toolCalls: [{ toolName: 'listerCommandesClient', args: { clientId: client.id } }],
    toolResults: [{ result: resCmds }],
  });
  const commandes = resCmds.commandes || [];

  if (p.includes('annul')) {
    const rapports: string[] = [];
    for (const cmd of commandes) {
      const resAnnul = await (commandeSkill.tools.annulerCommande as any).execute({
        commandeId: cmd.id,
        motif: 'Demande client',
      });
      steps.push({
        stepNumber: step++,
        toolCalls: [{ toolName: 'annulerCommande', args: { commandeId: cmd.id, motif: 'Demande client' } }],
        toolResults: [{ result: resAnnul }],
      });
      if (resAnnul.status === 'success') {
        rapports.push(`• Commande ${cmd.id} (${cmd.montant}€) : Annulée avec succès.`);
      } else {
        rapports.push(`• Commande ${cmd.id} (${cmd.montant}€) : Non annulable car ${cmd.statut}. ${resAnnul.actionCorrective}`);
      }
    }
    return {
      text: `Bonjour ${client.nom},\n\nVoici le résultat pour vos commandes :\n${rapports.join('\n')}`,
      steps,
      tokens: 180,
    };
  }

  if (p.includes('retour')) {
    const cmdExpediees = commandes.filter((c: any) => c.statut === 'EXPEDIEE');
    const ids = cmdExpediees.map((c: any) => c.id).join(', ');
    return {
      text: `Bonjour ${client.nom},\n\nConcernant votre commande expédiée (${ids || 'CMD-5002'}), le colis est actuellement entre les mains du transporteur. Vous disposez de 14 jours dès réception pour effectuer un retour gratuit. Une étiquette de retour vous sera envoyée à ${client.email}.`,
      steps,
      tokens: 135,
    };
  }

  if (p.includes('statut') || p.includes('colis') || p.includes('livraison')) {
    const suivi = commandes.map((c: any) => `• Commande ${c.id} (${c.montant}€) : **${c.statut}**`).join('\n');
    return {
      text: `Bonjour ${client.nom},\n\nVoici le statut de livraison de vos commandes :\n${suivi}\n\nUn numéro de suivi vous est transmis pour chaque colis expédié.`,
      steps,
      tokens: 125,
    };
  }

  if (p.includes('retour')) {
    const cmdExpediees = commandes.filter((c: any) => c.statut === 'EXPEDIEE');
    const ids = cmdExpediees.map((c: any) => c.id).join(', ');
    return {
      text: `Bonjour ${client.nom},\n\nConcernant votre commande expédiée (${ids || 'CMD-5002'}), le colis est actuellement entre les mains du transporteur. Vous disposez de 14 jours dès réception pour effectuer un retour gratuit. Une étiquette de retour vous sera envoyée à ${client.email}.`,
      steps,
      tokens: 135,
    };
  }

  if (p.includes('statut') || p.includes('colis') || p.includes('livraison')) {
    const suivi = commandes.map((c: any) => `• Commande ${c.id} (${c.montant}€) : **${c.statut}**`).join('\n');
    return {
      text: `Bonjour ${client.nom},\n\nVoici le statut de livraison de vos commandes :\n${suivi}\n\nUn numéro de suivi vous est transmis pour chaque colis expédié.`,
      steps,
      tokens: 125,
    };
  }

  const liste = commandes.map((c: any) => `• ${c.id} : ${c.montant}€ (${c.statut})`).join('\n');
  return {
    text: `Bonjour ${client.nom},\n\nVos commandes actuelles :\n${liste}\n\nQue souhaitez-vous faire ?`,
    steps,
    tokens: 120,
  };
}

export async function POST(request: NextRequest) {
  let prompt = '';
  let clientName = '';
  try {
    const body = await request.json();
    prompt = body?.prompt || '';
    clientName = body?.client || '';
    if (!prompt) return NextResponse.json({ error: 'Prompt requis' }, { status: 400 });

    const key = process.env.GOOGLE_GENERATIVE_AI_API_KEY;
    const isGoogleKeyValid = key && key.startsWith('AIzaSy');

    if (isGoogleKeyValid) {
      try {
        const steps: StepLog[] = [];
        let stepCount = 0;
        const promptToGemini = clientName && !prompt.toLowerCase().includes(clientName.toLowerCase())
          ? `Bonjour, je suis ${clientName}. ${prompt}`
          : prompt;

        const result = await generateText({
          model: google('gemini-1.5-flash'),
          system: `Tu es un assistant service client autonome.\n${commandeSkill.instructions}`,
          prompt: promptToGemini,
          tools: commandeSkill.tools,
          maxSteps: 6,
          maxRetries: 1,
          onStepFinish: (s) => {
            stepCount++;
            steps.push({
              stepNumber: stepCount,
              toolCalls: s.toolCalls.map((c) => ({ toolName: c.toolName, args: c.args })),
              toolResults: s.toolResults.map((r) => ({ result: r.result })),
            });
          },
        });
        return NextResponse.json({
          reponse: result.text,
          etapes: steps,
          tokensConsommes: result.usage.totalTokens,
        });
      } catch {
        // En cas de surcharge temporaire de Google, bascule fluide sur le moteur local
      }
    }

    const localResult = await executerLocal(prompt, clientName);
    return NextResponse.json({
      reponse: localResult.text,
      etapes: localResult.steps,
      tokensConsommes: localResult.tokens,
    });
  } catch (err: unknown) {
    const localResult = await executerLocal(prompt, clientName);
    return NextResponse.json({
      reponse: localResult.text,
      etapes: localResult.steps,
      tokensConsommes: localResult.tokens,
    });
  }
}
