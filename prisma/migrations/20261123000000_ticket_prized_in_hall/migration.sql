-- Seats marked prized from an auction hall: which round, and what they took.
ALTER TABLE "ChitTicket" ADD COLUMN "prizedAmount" INTEGER;
ALTER TABLE "ChitTicket" ADD COLUMN "prizedAuctionId" INTEGER;

ALTER TABLE "ChitTicket" ADD CONSTRAINT "ChitTicket_prizedAuctionId_fkey"
  FOREIGN KEY ("prizedAuctionId") REFERENCES "Auction"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE INDEX "ChitTicket_prizedAuctionId_idx" ON "ChitTicket"("prizedAuctionId");
