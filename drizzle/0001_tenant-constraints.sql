ALTER TABLE "documents" ADD CONSTRAINT "documents_id_owner_unique" UNIQUE("id","owner_id");--> statement-breakpoint
ALTER TABLE "document_entitlements" ADD CONSTRAINT "document_entitlements_document_owner_fk" FOREIGN KEY ("document_id","owner_id") REFERENCES "public"."documents"("id","owner_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_payments" ADD CONSTRAINT "document_payments_document_owner_fk" FOREIGN KEY ("document_id","owner_id") REFERENCES "public"."documents"("id","owner_id") ON DELETE cascade ON UPDATE no action;
