import type { Metadata } from 'next';
import { AuthForm } from '@/components/AuthForm';
export const metadata:Metadata={title:'Créer un compte — DEVISFLASH',description:'Créez votre compte DEVISFLASH et gérez vos devis professionnels depuis un espace unique.'};
export default function SignupPage(){return <AuthForm mode="signup"/>}
