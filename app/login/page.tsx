import type { Metadata } from 'next';
import { AuthForm } from '@/components/AuthForm';
export const metadata:Metadata={title:'Se connecter — DEVISFLASH',description:'Connectez-vous à votre espace DEVISFLASH pour retrouver vos devis, proformas et reçus.'};
export default function LoginPage(){return <AuthForm mode="login"/>}
